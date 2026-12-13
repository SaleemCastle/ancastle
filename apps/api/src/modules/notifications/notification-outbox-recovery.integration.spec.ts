import { randomUUID } from 'node:crypto';
import { NotificationJobStatus } from '../../generated/prisma/client.js';
import { temporaryDatabase } from '../../test/temporary-database.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { NotificationEventProcessor } from './notification-event-processor.js';
import { NotificationOutboxWorker } from './notification-outbox-worker.js';

describe('M9-11 notification outbox recovery (isolated PostgreSQL)', () => {
  it('reclaims an expired claim after restart and completes one idempotent projection', async () => {
    const database = await temporaryDatabase();
    const { prisma } = database;
    const oldClaimToken = randomUUID();

    try {
      const organization = await prisma.organization.create({
        data: {
          name: 'Notification recovery tenant',
          slug: `notification-recovery-${randomUUID()}`,
        },
      });
      const user = await prisma.user.create({
        data: {
          email: `notification-recovery-${randomUUID()}@example.com`,
          passwordHash: 'unused',
        },
      });
      await prisma.organizationMembership.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          role: 'OWNER',
        },
      });

      const event = await prisma.notificationOutboxEvent.create({
        data: {
          organizationId: organization.id,
          eventType: 'ORDER_CONFIRMED',
          severity: 'ACTION_REQUIRED',
          sourceType: 'ORDER_EVENT',
          sourceId: randomUUID(),
          deduplicationKey: `recovery:${randomUUID()}`,
          occurredAt: new Date(),
          status: NotificationJobStatus.PROCESSING,
          attemptCount: 1,
          lockedUntil: new Date(Date.now() - 1_000),
          claimToken: oldClaimToken,
        },
      });

      const redisClient = {
        set: async () => 'OK',
        eval: async () => 1,
      };
      const worker = new NotificationOutboxWorker(
        prisma,
        { getClient: () => redisClient } as never,
        new NotificationEventProcessor(prisma, new AuthorizationService()),
      );

      await (worker as unknown as { tick: () => Promise<void> }).tick();

      const recovered = await prisma.notificationOutboxEvent.findUniqueOrThrow({
        where: { id: event.id },
        select: {
          status: true,
          attemptCount: true,
          claimToken: true,
          lockedUntil: true,
          processedAt: true,
        },
      });
      expect(recovered).toMatchObject({
        status: NotificationJobStatus.COMPLETED,
        attemptCount: 2,
        claimToken: null,
        lockedUntil: null,
      });
      expect(recovered.processedAt).toBeInstanceOf(Date);

      const projections = await prisma.notification.findMany({
        where: { organizationId: organization.id, outboxEventId: event.id },
        select: { outboxEventId: true },
      });
      expect(projections).toEqual([{ outboxEventId: event.id }]);

      // A delayed delivery from the previous process has a stale claim token.
      await new NotificationEventProcessor(
        prisma,
        new AuthorizationService(),
      ).processClaimed(event.id, oldClaimToken);
      await expect(
        prisma.notification.count({
          where: { organizationId: organization.id, outboxEventId: event.id },
        }),
      ).resolves.toBe(1);
    } finally {
      await database.dispose();
    }
  }, 120_000);
});
