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
    notificationOutboxEvent: {
      updateMany: ReturnType<typeof vi.fn>;
      createMany: ReturnType<typeof vi.fn>;
    };
    flock: { findMany: ReturnType<typeof vi.fn> };
    deliveryRun: { findMany: ReturnType<typeof vi.fn> };
    invoice: { findMany: ReturnType<typeof vi.fn> };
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
      deliveryRun: { findMany: vi.fn().mockResolvedValue([]) },
      invoice: { findMany: vi.fn().mockResolvedValue([]) },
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

  it('reconciles Jamaica scheduled orders and exact unpaid invoice reminders', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-13T14:00:00.000Z'));
    prisma.deliveryRun.findMany.mockResolvedValue([
      {
        organizationId: 'organization-1',
        scheduledDate: new Date('2026-12-14T00:00:00.000Z'),
        stops: [{ orderId: 'order-1' }],
      },
    ]);
    prisma.invoice.findMany.mockResolvedValue([
      {
        id: 'invoice-1',
        organizationId: 'organization-1',
        dueAt: new Date('2026-12-13T00:00:00.000Z'),
        grossAmount: { toFixed: () => '100.00' },
        paymentAllocations: [
          { amount: { toFixed: () => '60.00' }, reversals: [] },
          {
            amount: { toFixed: () => '40.00' },
            reversals: [{ id: 'reversal-1' }],
          },
        ],
      },
      {
        id: 'invoice-2',
        organizationId: 'organization-1',
        dueAt: new Date('2026-12-13T00:00:00.000Z'),
        grossAmount: { toFixed: () => '100.00' },
        paymentAllocations: [
          { amount: { toFixed: () => '100.00' }, reversals: [] },
        ],
      },
    ]);

    try {
      await (worker as unknown as { tick: () => Promise<void> }).tick();
      const dueEvents = prisma.notificationOutboxEvent.createMany.mock
        .calls[0]?.[0].data as Array<Record<string, unknown>>;
      expect(dueEvents).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            eventType: 'INVOICE_DUE_REMINDER',
            sourceId: 'invoice-1',
          }),
        ]),
      );
      expect(dueEvents).toHaveLength(2);

      prisma.notificationOutboxEvent.createMany.mockClear();
      vi.setSystemTime(new Date('2026-12-14T14:00:00.000Z'));
      await (worker as unknown as { tick: () => Promise<void> }).tick();
    } finally {
      vi.useRealTimers();
    }

    const events = prisma.notificationOutboxEvent.createMany.mock.calls[0]?.[0]
      .data as Array<Record<string, unknown>>;
    expect(events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventType: 'INVOICE_OVERDUE_REMINDER',
          sourceId: 'invoice-1',
          occurrenceKey: '2026-12-14',
          farmId: null,
          deduplicationKey: 'invoice-overdue-reminder:invoice-1:2026-12-14',
        }),
      ]),
    );
    expect(events).toHaveLength(1);
    expect(prisma.invoice.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          dueAt: {
            gte: new Date('2026-12-12T00:00:00.000Z'),
            lte: new Date('2026-12-14T00:00:00.000Z'),
          },
        }),
      }),
    );
  });

  it('reconciles one farm-scoped overdue delivery reminder after 09:00 Jamaica time', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T14:00:00.000Z'));
    prisma.deliveryRun.findMany.mockResolvedValueOnce([
      {
        id: 'run-1',
        organizationId: 'organization-1',
        farmId: 'farm-1',
        scheduledDate: new Date('2026-12-12T00:00:00.000Z'),
      },
    ]);

    try {
      await (
        worker as unknown as {
          reconcileOverdueDeliveryReminders: () => Promise<void>;
        }
      ).reconcileOverdueDeliveryReminders();
    } finally {
      vi.useRealTimers();
    }

    expect(prisma.deliveryRun.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          scheduledDate: { lt: new Date('2026-12-14T00:00:00.000Z') },
          status: { in: ['PLANNED', 'READY', 'IN_TRANSIT'] },
        }),
      }),
    );
    expect(prisma.notificationOutboxEvent.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          organizationId: 'organization-1',
          farmId: 'farm-1',
          eventType: 'DELIVERY_OVERDUE_REMINDER',
          severity: 'ACTION_REQUIRED',
          sourceId: 'run-1',
          occurrenceKey: '2026-12-12',
          deduplicationKey: 'delivery-overdue-reminder:run-1:2026-12-12',
        }),
      ],
      skipDuplicates: true,
    });
  });
});
