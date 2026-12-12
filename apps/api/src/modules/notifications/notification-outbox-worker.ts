import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  NotificationJobStatus,
  type NotificationOutboxEvent,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import {
  NOTIFICATION_JOB_MAX_ATTEMPTS,
  notificationRetryDelayMs,
} from './notification-job-policy.js';
import { NotificationEventProcessor } from './notification-event-processor.js';

const POLL_INTERVAL_MS = 2_000;
const SCHEDULER_LEASE_MS = 5_000;
const JOB_LEASE_MS = 5 * 60_000;
const CLAIM_BATCH_SIZE = 20;
const SCHEDULER_LOCK_KEY = 'ancastle:notifications:outbox-scheduler:v1';

const RELEASE_LOCK_SCRIPT = `
  if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
  end
  return 0
`;

type ClaimedJob = Pick<
  NotificationOutboxEvent,
  'id' | 'claimToken' | 'attemptCount'
> & { claimToken: string };

@Injectable()
export class NotificationOutboxWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationOutboxWorker.name);
  private timer: NodeJS.Timeout | undefined;
  private activeTick: Promise<void> | undefined;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly processor: NotificationEventProcessor,
  ) {}

  onModuleInit(): void {
    if (process.env.NOTIFICATION_WORKER_ENABLED === 'false') return;
    this.scheduleTick();
    this.timer = setInterval(() => this.scheduleTick(), POLL_INTERVAL_MS);
    this.timer.unref();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    await this.activeTick;
  }

  private scheduleTick(): void {
    if (this.stopping || this.activeTick) return;
    this.activeTick = this.tick()
      .catch(() => {
        this.logger.error('Notification outbox scheduler tick failed');
      })
      .finally(() => {
        this.activeTick = undefined;
      });
  }

  private async tick(): Promise<void> {
    const token = randomUUID();
    const client = this.redis.getClient();
    const acquired = await client.set(SCHEDULER_LOCK_KEY, token, {
      NX: true,
      PX: SCHEDULER_LEASE_MS,
    });
    if (acquired !== 'OK') return;

    let jobs: ClaimedJob[];
    try {
      jobs = await this.claimDueJobs();
    } finally {
      await client.eval(RELEASE_LOCK_SCRIPT, {
        keys: [SCHEDULER_LOCK_KEY],
        arguments: [token],
      });
    }

    for (const job of jobs) {
      if (this.stopping) return;
      await this.process(job);
    }
  }

  private async claimDueJobs(): Promise<ClaimedJob[]> {
    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + JOB_LEASE_MS);

    return this.prisma.$transaction(async (transaction) => {
      await transaction.notificationOutboxEvent.updateMany({
        where: {
          status: NotificationJobStatus.PROCESSING,
          attemptCount: { gte: NOTIFICATION_JOB_MAX_ATTEMPTS },
          lockedUntil: { lte: now },
        },
        data: {
          status: NotificationJobStatus.DEAD,
          lockedUntil: null,
          claimToken: null,
          lastFailureCode: 'LEASE_EXPIRED_RETRY_LIMIT',
        },
      });

      return transaction.$queryRaw<ClaimedJob[]>`
        WITH due_jobs AS (
          SELECT "id"
          FROM "notification_outbox_events"
          WHERE "attemptCount" < ${NOTIFICATION_JOB_MAX_ATTEMPTS}
            AND (
              ("status" IN ('PENDING', 'RETRY') AND "availableAt" <= ${now})
              OR ("status" = 'PROCESSING' AND "lockedUntil" <= ${now})
            )
          ORDER BY "availableAt" ASC, "createdAt" ASC, "id" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT ${CLAIM_BATCH_SIZE}
        )
        UPDATE "notification_outbox_events" AS jobs
        SET "status" = 'PROCESSING',
            "attemptCount" = jobs."attemptCount" + 1,
            "lockedUntil" = ${leaseExpiresAt},
            "claimToken" = gen_random_uuid(),
            "lastFailureCode" = NULL
        FROM due_jobs
        WHERE jobs."id" = due_jobs."id"
        RETURNING jobs."id", jobs."claimToken", jobs."attemptCount"
      `;
    });
  }

  private async process(job: ClaimedJob): Promise<void> {
    try {
      await this.processor.processClaimed(job.id, job.claimToken);
    } catch {
      await this.recordFailure(job);
    }
  }

  private async recordFailure(job: ClaimedJob): Promise<void> {
    const attemptsExhausted = job.attemptCount >= NOTIFICATION_JOB_MAX_ATTEMPTS;
    const delayMs = notificationRetryDelayMs(job.attemptCount);
    await this.prisma.notificationOutboxEvent.updateMany({
      where: {
        id: job.id,
        status: NotificationJobStatus.PROCESSING,
        claimToken: job.claimToken,
      },
      data: {
        status: attemptsExhausted
          ? NotificationJobStatus.DEAD
          : NotificationJobStatus.RETRY,
        availableAt: attemptsExhausted
          ? undefined
          : new Date(Date.now() + delayMs),
        lockedUntil: null,
        claimToken: null,
        lastFailureCode: 'PROCESSING_FAILED',
      },
    });
    if (!attemptsExhausted) {
      this.logger.warn('Notification job failed and was scheduled for retry');
    }
  }
}
