import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationJobStatus } from '../../generated/prisma/client.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { RedisService } from '../../infrastructure/redis/redis.service.js';
import type { NotificationEventProcessor } from './notification-event-processor.js';
import { NotificationOutboxWorker } from './notification-outbox-worker.js';

const claimedJob = {
  id: 'c2e58f4b-a938-40ea-9e96-e1ea1a0c4167',
  claimToken: '78a30a8a-5f46-4835-99cb-5804511d527a',
  attemptCount: 1,
};

describe('NotificationOutboxWorker', () => {
  let worker: NotificationOutboxWorker;
  let transaction: {
    notificationOutboxEvent: { updateMany: ReturnType<typeof vi.fn> };
    $queryRaw: ReturnType<typeof vi.fn>;
  };
  let prisma: PrismaService & {
    $transaction: ReturnType<typeof vi.fn>;
    notificationOutboxEvent: { updateMany: ReturnType<typeof vi.fn> };
    flock: { findMany: ReturnType<typeof vi.fn> };
  };
  let redisClient: {
    set: ReturnType<typeof vi.fn>;
    eval: ReturnType<typeof vi.fn>;
  };
  let processor: { processClaimed: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    transaction = {
      notificationOutboxEvent: {
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      $queryRaw: vi.fn().mockResolvedValue([claimedJob]),
    };
    prisma = {
      $transaction: vi.fn((callback: (client: typeof transaction) => unknown) =>
        callback(transaction),
      ),
      notificationOutboxEvent: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        createMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      flock: { findMany: vi.fn().mockResolvedValue([]) },
    } as unknown as PrismaService & typeof prisma;
    redisClient = {
      set: vi.fn().mockResolvedValue('OK'),
      eval: vi.fn().mockResolvedValue(1),
    };
    processor = { processClaimed: vi.fn().mockResolvedValue(undefined) };
    worker = new NotificationOutboxWorker(
      prisma,
      { getClient: () => redisClient } as unknown as RedisService,
      processor as unknown as NotificationEventProcessor,
    );
  });

  it('uses a Redis scheduler lease and PostgreSQL skip-locked claims before processing', async () => {
    await (worker as unknown as { tick: () => Promise<void> }).tick();

    expect(redisClient.set).toHaveBeenCalledWith(
      'ancastle:notifications:outbox-scheduler:v1',
      expect.any(String),
      { NX: true, PX: 5_000 },
    );
    expect(transaction.$queryRaw.mock.calls[0]?.[0].join('')).toContain(
      'FOR UPDATE SKIP LOCKED',
    );
    expect(processor.processClaimed).toHaveBeenCalledWith(
      claimedJob.id,
      claimedJob.claimToken,
    );
    expect(redisClient.eval).toHaveBeenCalledTimes(1);
  });

  it('records only a safe retry code when a processor fails', async () => {
    processor.processClaimed.mockRejectedValue(
      new Error('private source payload'),
    );

    await (worker as unknown as { tick: () => Promise<void> }).tick();

    expect(prisma.notificationOutboxEvent.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: claimedJob.id,
          status: NotificationJobStatus.PROCESSING,
          claimToken: claimedJob.claimToken,
        },
        data: expect.objectContaining({
          status: NotificationJobStatus.RETRY,
          lockedUntil: null,
          claimToken: null,
          lastFailureCode: 'PROCESSING_FAILED',
        }),
      }),
    );
    expect(
      JSON.stringify(prisma.notificationOutboxEvent.updateMany.mock.calls),
    ).not.toContain('private source payload');
  });

  it('leaves the durable outbox untouched when another instance owns the scheduler lease', async () => {
    redisClient.set.mockResolvedValue(null);

    await (worker as unknown as { tick: () => Promise<void> }).tick();

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(processor.processClaimed).not.toHaveBeenCalled();
    expect(redisClient.eval).not.toHaveBeenCalled();
  });
});
