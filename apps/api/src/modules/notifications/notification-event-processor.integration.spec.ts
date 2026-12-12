import { randomUUID } from 'node:crypto';
import { NotificationJobStatus } from '../../generated/prisma/client.js';
import { temporaryDatabase } from '../../test/temporary-database.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { NotificationEventProcessor } from './notification-event-processor.js';

describe('M9-03 notification event processing (isolated PostgreSQL)', () => {
  it('fans out idempotently to current authorized farm readers and honors preference policy', async () => {
    const database = await temporaryDatabase();
    const { prisma } = database;
    try {
      const organization = await prisma.organization.create({
        data: {
          name: 'Notification worker tenant',
          slug: `worker-${randomUUID()}`,
        },
      });
      const foreignOrganization = await prisma.organization.create({
        data: { name: 'Foreign tenant', slug: `foreign-${randomUUID()}` },
      });
      const farm = await prisma.farm.create({
        data: {
          organizationId: organization.id,
          name: 'Worker farm',
          code: 'WORKER',
        },
      });
      const users = await Promise.all(
        Array.from({ length: 4 }, (_, index) =>
          prisma.user.create({
            data: {
              email: `${randomUUID()}@example.com`,
              passwordHash: `unused-${index}`,
            },
          }),
        ),
      );
      const [owner, assignedStaff, unassignedStaff, foreignAdmin] =
        await Promise.all([
          prisma.organizationMembership.create({
            data: {
              organizationId: organization.id,
              userId: users[0].id,
              role: 'OWNER',
            },
          }),
          prisma.organizationMembership.create({
            data: {
              organizationId: organization.id,
              userId: users[1].id,
              role: 'STAFF',
            },
          }),
          prisma.organizationMembership.create({
            data: {
              organizationId: organization.id,
              userId: users[2].id,
              role: 'STAFF',
            },
          }),
          prisma.organizationMembership.create({
            data: {
              organizationId: foreignOrganization.id,
              userId: users[3].id,
              role: 'ADMIN',
            },
          }),
        ]);
      await prisma.farmAccessAssignment.create({
        data: {
          organizationId: organization.id,
          membershipId: assignedStaff.id,
          farmId: farm.id,
        },
      });
      await prisma.notificationPreference.createMany({
        data: [owner.id, assignedStaff.id].map((membershipId) => ({
          organizationId: organization.id,
          membershipId,
          category: 'DELIVERY' as const,
          inAppEnabled: false,
        })),
      });

      const actionRequired = await prisma.notificationOutboxEvent.create({
        data: {
          organizationId: organization.id,
          farmId: farm.id,
          eventType: 'DELIVERY_PARTIAL',
          severity: 'ACTION_REQUIRED',
          sourceType: 'DELIVERY_EVENT',
          sourceId: randomUUID(),
          deduplicationKey: `partial:${randomUUID()}`,
          occurredAt: new Date(),
          status: NotificationJobStatus.PROCESSING,
          lockedUntil: new Date(Date.now() + 60_000),
          claimToken: randomUUID(),
        },
      });
      const informational = await prisma.notificationOutboxEvent.create({
        data: {
          organizationId: organization.id,
          farmId: farm.id,
          eventType: 'DELIVERY_DISPATCHED',
          severity: 'INFORMATIONAL',
          sourceType: 'DELIVERY_EVENT',
          sourceId: randomUUID(),
          deduplicationKey: `dispatch:${randomUUID()}`,
          occurredAt: new Date(),
          status: NotificationJobStatus.PROCESSING,
          lockedUntil: new Date(Date.now() + 60_000),
          claimToken: randomUUID(),
        },
      });

      const processor = new NotificationEventProcessor(
        prisma,
        new AuthorizationService(),
      );
      await processor.processClaimed(
        actionRequired.id,
        actionRequired.claimToken!,
      );
      await processor.processClaimed(
        informational.id,
        informational.claimToken!,
      );
      await processor.processClaimed(
        actionRequired.id,
        actionRequired.claimToken!,
      );

      const projections = await prisma.notification.findMany({
        where: { organizationId: organization.id },
        select: { recipientMembershipId: true, outboxEventId: true },
      });
      expect(projections).toHaveLength(2);
      expect(
        projections.map(({ recipientMembershipId }) => recipientMembershipId),
      ).toEqual(expect.arrayContaining([owner.id, assignedStaff.id]));
      expect(
        projections.every(
          ({ outboxEventId }) => outboxEventId === actionRequired.id,
        ),
      ).toBe(true);
      expect(
        projections.some(
          ({ recipientMembershipId }) =>
            recipientMembershipId === unassignedStaff.id,
        ),
      ).toBe(false);
      expect(
        projections.some(
          ({ recipientMembershipId }) =>
            recipientMembershipId === foreignAdmin.id,
        ),
      ).toBe(false);
      const completed = await prisma.notificationOutboxEvent.findMany({
        where: { id: { in: [actionRequired.id, informational.id] } },
        select: { status: true },
      });
      expect(completed).toEqual([
        { status: NotificationJobStatus.COMPLETED },
        { status: NotificationJobStatus.COMPLETED },
      ]);
    } finally {
      await database.dispose();
    }
  }, 120_000);
});
