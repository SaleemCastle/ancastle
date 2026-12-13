import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  DeliveryStatus,
  NotificationEventType,
  NotificationJobStatus,
  NotificationSeverity,
  NotificationSourceType,
  OrderState,
  type NotificationOutboxEvent,
  type Prisma,
} from '../../generated/prisma/client.js';
import { PrismaService } from '../../database/prisma.service.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import {
  NOTIFICATION_JOB_MAX_ATTEMPTS,
  notificationRetryDelayMs,
} from './notification-job-policy.js';
import { NotificationEventProcessor } from './notification-event-processor.js';
import {
  calendarDaysBetween,
  jamaicaCalendarDate,
  maturityReminderDue,
  mortalityThresholdReached,
} from './flock-reminder-policy.js';
import {
  calendarDateOffset,
  invoiceHasOutstandingBalance,
  scheduledReminderDue,
} from './sales-reminder-policy.js';

const POLL_INTERVAL_MS = 2_000;
const SCHEDULER_LEASE_MS = 5_000;
const JOB_LEASE_MS = 5 * 60_000;
const CLAIM_BATCH_SIZE = 20;
const SCHEDULER_LOCK_KEY = 'ancastle:notifications:outbox-scheduler:v1';
const FLOCK_REMINDER_LOCK_KEY = 'ancastle:notifications:flock-reminders:v1';
const FLOCK_REMINDER_INTERVAL_MS = 60_000;
const SALES_REMINDER_LOCK_KEY = 'ancastle:notifications:sales-reminders:v1';
const DELIVERY_REMINDER_LOCK_KEY =
  'ancastle:notifications:delivery-reminders:v1';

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
      await this.reconcileFlockReminders();
      await this.reconcileSalesReminders();
      await this.reconcileOverdueDeliveryReminders();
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

  private async reconcileFlockReminders(): Promise<void> {
    const client = this.redis.getClient();
    const acquired = await client.set(FLOCK_REMINDER_LOCK_KEY, 'running', {
      NX: true,
      PX: FLOCK_REMINDER_INTERVAL_MS,
    });
    if (acquired !== 'OK') return;

    const now = new Date();
    const today = jamaicaCalendarDate(now);
    const flocks = await this.prisma.flock.findMany({
      where: {
        isActive: true,
        OR: [
          { expectedMaturityDate: { lte: new Date(`${today}T00:00:00.000Z`) } },
          { mortalityAlertThresholdPercent: { not: null } },
          { feedInactivityReminderDays: { not: null } },
        ],
      },
      select: {
        id: true,
        organizationId: true,
        farmId: true,
        placementDate: true,
        startingBirdCount: true,
        expectedMaturityDate: true,
        mortalityAlertThresholdPercent: true,
        feedInactivityReminderDays: true,
        mortalityEvents: {
          where: { reversesEventId: null, reversals: { none: {} } },
          select: { deathCount: true },
        },
        feedUsages: {
          where: { reversesUsageId: null, reversals: { none: {} } },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take: 1,
          select: { id: true, occurredAt: true },
        },
      },
    });

    const events: Prisma.NotificationOutboxEventCreateManyInput[] = [];
    for (const flock of flocks) {
      const add = (eventType: NotificationEventType, key: string) => {
        events.push({
          organizationId: flock.organizationId,
          farmId: flock.farmId,
          eventType,
          severity: NotificationSeverity.INFORMATIONAL,
          sourceType: NotificationSourceType.FLOCK_REMINDER,
          sourceId: randomUUID(),
          deduplicationKey: key,
          occurredAt: now,
        });
      };

      if (
        flock.expectedMaturityDate &&
        maturityReminderDue(
          flock.expectedMaturityDate.toISOString().slice(0, 10),
          now,
        )
      ) {
        const maturityDate = flock.expectedMaturityDate
          .toISOString()
          .slice(0, 10);
        add(
          NotificationEventType.FLOCK_MATURITY_DUE,
          `flock-maturity:${flock.id}:${maturityDate}`,
        );
      }

      if (flock.mortalityAlertThresholdPercent) {
        const mortality = flock.mortalityEvents.reduce(
          (sum, event) => sum + event.deathCount,
          0,
        );
        const threshold = Number(flock.mortalityAlertThresholdPercent);
        if (
          mortalityThresholdReached(
            flock.startingBirdCount,
            mortality,
            threshold,
          )
        ) {
          add(
            NotificationEventType.FLOCK_MORTALITY_THRESHOLD,
            `flock-mortality-threshold:${flock.id}:${threshold}`,
          );
        }
      }

      if (flock.feedInactivityReminderDays !== null) {
        const anchor = flock.feedUsages[0]?.occurredAt
          ? jamaicaCalendarDate(flock.feedUsages[0].occurredAt)
          : flock.placementDate.toISOString().slice(0, 10);
        if (
          calendarDaysBetween(anchor, today) >= flock.feedInactivityReminderDays
        ) {
          const anchorId = flock.feedUsages[0]?.id ?? `placement-${anchor}`;
          add(
            NotificationEventType.FLOCK_FEED_INACTIVITY,
            `flock-feed-inactivity:${flock.id}:${anchorId}:${flock.feedInactivityReminderDays}`,
          );
        }
      }
    }

    if (events.length > 0) {
      await this.prisma.notificationOutboxEvent.createMany({
        data: events,
        skipDuplicates: true,
      });
    }
  }

  private async reconcileSalesReminders(): Promise<void> {
    const client = this.redis.getClient();
    const acquired = await client.set(SALES_REMINDER_LOCK_KEY, 'running', {
      NX: true,
      PX: FLOCK_REMINDER_INTERVAL_MS,
    });
    if (acquired !== 'OK') return;

    const now = new Date();
    const today = jamaicaCalendarDate(now);
    const tomorrow = calendarDateOffset(today, 1);
    const todayUtc = new Date(`${today}T00:00:00.000Z`);
    const tomorrowUtc = new Date(`${tomorrow}T00:00:00.000Z`);
    const orderReminderById = new Map<
      string,
      Prisma.NotificationOutboxEventCreateManyInput
    >();
    const runs = await this.prisma.deliveryRun.findMany({
      where: {
        status: { in: [DeliveryStatus.PLANNED, DeliveryStatus.READY] },
        scheduledDate: { gte: todayUtc, lte: tomorrowUtc },
        organization: { isActive: true },
        farm: { isActive: true },
        stops: {
          some: {
            status: { in: [DeliveryStatus.PLANNED, DeliveryStatus.READY] },
            order: {
              commercialState: OrderState.CONFIRMED,
              organization: { isActive: true },
            },
          },
        },
      },
      orderBy: [{ scheduledDate: 'asc' }, { id: 'asc' }],
      select: {
        organizationId: true,
        scheduledDate: true,
        stops: {
          where: {
            status: { in: [DeliveryStatus.PLANNED, DeliveryStatus.READY] },
            order: {
              commercialState: OrderState.CONFIRMED,
              organization: { isActive: true },
            },
          },
          select: { orderId: true },
        },
      },
    });

    for (const run of runs) {
      const scheduledDate = run.scheduledDate.toISOString().slice(0, 10);
      const reminderDate = calendarDateOffset(scheduledDate, -1);
      if (!scheduledReminderDue(reminderDate, now)) continue;

      for (const stop of run.stops) {
        if (orderReminderById.has(stop.orderId)) continue;
        orderReminderById.set(stop.orderId, {
          organizationId: run.organizationId,
          farmId: null,
          eventType: NotificationEventType.ORDER_DELIVERY_REMINDER,
          severity: NotificationSeverity.INFORMATIONAL,
          sourceType: NotificationSourceType.ORDER_DELIVERY_REMINDER,
          sourceId: stop.orderId,
          occurrenceKey: reminderDate,
          deduplicationKey: `order-delivery-reminder:${stop.orderId}:${scheduledDate}`,
          occurredAt: now,
        });
      }
    }

    const invoiceStartDate = calendarDateOffset(today, -2);
    const invoices = await this.prisma.invoice.findMany({
      where: {
        status: 'ISSUED',
        dueAt: {
          gte: new Date(`${invoiceStartDate}T00:00:00.000Z`),
          lte: todayUtc,
        },
        organization: { isActive: true },
      },
      select: {
        id: true,
        organizationId: true,
        dueAt: true,
        grossAmount: true,
        paymentAllocations: {
          select: {
            amount: true,
            reversals: { select: { id: true } },
          },
        },
      },
    });

    const events = [...orderReminderById.values()];
    for (const invoice of invoices) {
      const dueDate = invoice.dueAt.toISOString().slice(0, 10);
      const hasOutstandingBalance = invoiceHasOutstandingBalance(
        invoice.grossAmount.toFixed(2),
        invoice.paymentAllocations.map((allocation) => ({
          amount: allocation.amount.toFixed(2),
          reversed: allocation.reversals.length > 0,
        })),
      );
      if (!hasOutstandingBalance) continue;

      if (scheduledReminderDue(dueDate, now)) {
        events.push({
          organizationId: invoice.organizationId,
          farmId: null,
          eventType: NotificationEventType.INVOICE_DUE_REMINDER,
          severity: NotificationSeverity.INFORMATIONAL,
          sourceType: NotificationSourceType.INVOICE_DUE_REMINDER,
          sourceId: invoice.id,
          occurrenceKey: dueDate,
          deduplicationKey: `invoice-due-reminder:${invoice.id}:${dueDate}`,
          occurredAt: now,
        });
      }

      const overdueDate = calendarDateOffset(dueDate, 1);
      if (scheduledReminderDue(overdueDate, now)) {
        events.push({
          organizationId: invoice.organizationId,
          farmId: null,
          eventType: NotificationEventType.INVOICE_OVERDUE_REMINDER,
          severity: NotificationSeverity.INFORMATIONAL,
          sourceType: NotificationSourceType.INVOICE_OVERDUE_REMINDER,
          sourceId: invoice.id,
          occurrenceKey: overdueDate,
          deduplicationKey: `invoice-overdue-reminder:${invoice.id}:${overdueDate}`,
          occurredAt: now,
        });
      }
    }

    if (events.length > 0) {
      await this.prisma.notificationOutboxEvent.createMany({
        data: events,
        skipDuplicates: true,
      });
    }
  }

  private async reconcileOverdueDeliveryReminders(): Promise<void> {
    const client = this.redis.getClient();
    const acquired = await client.set(DELIVERY_REMINDER_LOCK_KEY, 'running', {
      NX: true,
      PX: FLOCK_REMINDER_INTERVAL_MS,
    });
    if (acquired !== 'OK') return;

    const now = new Date();
    const today = jamaicaCalendarDate(now);
    if (!scheduledReminderDue(today, now)) return;

    const todayUtc = new Date(`${today}T00:00:00.000Z`);
    const runs = await this.prisma.deliveryRun.findMany({
      where: {
        status: {
          in: [
            DeliveryStatus.PLANNED,
            DeliveryStatus.READY,
            DeliveryStatus.IN_TRANSIT,
          ],
        },
        scheduledDate: { lt: todayUtc },
        organization: { isActive: true },
        farm: { isActive: true },
      },
      select: {
        id: true,
        organizationId: true,
        farmId: true,
        scheduledDate: true,
      },
      orderBy: [{ scheduledDate: 'asc' }, { id: 'asc' }],
    });

    const events: Prisma.NotificationOutboxEventCreateManyInput[] = [];
    for (const run of runs) {
      const scheduledDate = run.scheduledDate.toISOString().slice(0, 10);
      if (calendarDaysBetween(scheduledDate, today) < 1) continue;
      events.push({
        organizationId: run.organizationId,
        farmId: run.farmId,
        eventType: NotificationEventType.DELIVERY_OVERDUE_REMINDER,
        severity: NotificationSeverity.ACTION_REQUIRED,
        sourceType: NotificationSourceType.DELIVERY_OVERDUE_REMINDER,
        sourceId: run.id,
        occurrenceKey: scheduledDate,
        deduplicationKey: `delivery-overdue-reminder:${run.id}:${scheduledDate}`,
        occurredAt: now,
      });
    }

    if (events.length > 0) {
      await this.prisma.notificationOutboxEvent.createMany({
        data: events,
        skipDuplicates: true,
      });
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
