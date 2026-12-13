import { randomUUID } from 'node:crypto';
import { temporaryDatabase } from '../test/temporary-database.js';

describe('M9-02 notification persistence (isolated PostgreSQL)', () => {
  it('enforces tenant, farm, recipient, preference, and deduplication constraints', async () => {
    const database = await temporaryDatabase();
    const { prisma } = database;
    try {
      const organization = await prisma.organization.create({
        data: { name: 'Notification tenant', slug: `notify-${randomUUID()}` },
      });
      const otherOrganization = await prisma.organization.create({
        data: {
          name: 'Other notification tenant',
          slug: `notify-${randomUUID()}`,
        },
      });
      const farm = await prisma.farm.create({
        data: {
          organizationId: organization.id,
          name: 'Notification farm',
          code: 'NORTH',
        },
      });
      const otherFarm = await prisma.farm.create({
        data: {
          organizationId: otherOrganization.id,
          name: 'Other notification farm',
          code: 'NORTH',
        },
      });
      const user = await prisma.user.create({
        data: { email: `${randomUUID()}@example.com`, passwordHash: 'unused' },
      });
      const otherUser = await prisma.user.create({
        data: { email: `${randomUUID()}@example.com`, passwordHash: 'unused' },
      });
      const membership = await prisma.organizationMembership.create({
        data: { organizationId: organization.id, userId: user.id },
      });
      const otherMembership = await prisma.organizationMembership.create({
        data: { organizationId: otherOrganization.id, userId: otherUser.id },
      });
      const occurredAt = new Date('2026-12-12T10:00:00.000Z');
      const sourceId = randomUUID();
      const deduplicationKey = `delivery:${sourceId}:partial`;
      const event = await prisma.notificationOutboxEvent.create({
        data: {
          organizationId: organization.id,
          farmId: farm.id,
          eventType: 'DELIVERY_PARTIAL',
          severity: 'ACTION_REQUIRED',
          sourceType: 'DELIVERY_EVENT',
          sourceId,
          deduplicationKey,
          occurredAt,
        },
      });

      await expect(
        prisma.notificationOutboxEvent.create({
          data: {
            organizationId: organization.id,
            farmId: farm.id,
            eventType: 'DELIVERY_PARTIAL',
            severity: 'ACTION_REQUIRED',
            sourceType: 'DELIVERY_EVENT',
            sourceId: randomUUID(),
            deduplicationKey,
            occurredAt,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      const scheduledReminder = {
        organizationId: organization.id,
        farmId: null,
        eventType: 'ORDER_DELIVERY_REMINDER' as const,
        severity: 'INFORMATIONAL' as const,
        sourceType: 'ORDER_DELIVERY_REMINDER' as const,
        sourceId,
        occurrenceKey: '2026-12-13',
        deduplicationKey: `order-reminder:${sourceId}:2026-12-13`,
        occurredAt,
      };
      await prisma.notificationOutboxEvent.create({ data: scheduledReminder });
      await prisma.notificationOutboxEvent.create({
        data: {
          ...scheduledReminder,
          occurrenceKey: '2026-12-14',
          deduplicationKey: `order-reminder:${sourceId}:2026-12-14`,
        },
      });
      await expect(
        prisma.notificationOutboxEvent.create({
          data: {
            ...scheduledReminder,
            deduplicationKey: `order-reminder:${sourceId}:duplicate`,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await expect(
        prisma.notificationOutboxEvent.create({
          data: {
            organizationId: organization.id,
            farmId: farm.id,
            eventType: 'DELIVERY_PARTIAL',
            severity: 'ACTION_REQUIRED',
            sourceType: 'DELIVERY_EVENT',
            sourceId,
            deduplicationKey: `different-key:${sourceId}`,
            occurredAt,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await expect(
        prisma.notificationOutboxEvent.create({
          data: {
            organizationId: organization.id,
            farmId: farm.id,
            eventType: 'DELIVERY_PARTIAL',
            severity: 'INFORMATIONAL',
            sourceType: 'DELIVERY_EVENT',
            sourceId: randomUUID(),
            deduplicationKey: `wrong-severity:${randomUUID()}`,
            occurredAt,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2039' });
      const otherEvent = await prisma.notificationOutboxEvent.create({
        data: {
          organizationId: otherOrganization.id,
          farmId: otherFarm.id,
          eventType: 'DELIVERY_PARTIAL',
          severity: 'ACTION_REQUIRED',
          sourceType: 'DELIVERY_EVENT',
          sourceId,
          deduplicationKey,
          occurredAt,
        },
      });

      await expect(
        prisma.notificationOutboxEvent.create({
          data: {
            organizationId: organization.id,
            farmId: otherFarm.id,
            eventType: 'DELIVERY_PARTIAL',
            severity: 'ACTION_REQUIRED',
            sourceType: 'DELIVERY_EVENT',
            sourceId: randomUUID(),
            deduplicationKey: `foreign-farm:${randomUUID()}`,
            occurredAt,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });

      const notification = await prisma.notification.create({
        data: {
          organizationId: organization.id,
          recipientMembershipId: membership.id,
          outboxEventId: event.id,
          expiresAt: new Date('2027-12-12T10:00:00.000Z'),
        },
      });
      await expect(
        prisma.notification.create({
          data: {
            organizationId: organization.id,
            recipientMembershipId: membership.id,
            outboxEventId: event.id,
            expiresAt: new Date('2027-12-12T10:00:00.000Z'),
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });

      await expect(
        prisma.notification.create({
          data: {
            organizationId: organization.id,
            recipientMembershipId: otherMembership.id,
            outboxEventId: event.id,
            expiresAt: new Date('2027-12-12T10:00:00.000Z'),
          },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
      await expect(
        prisma.notification.create({
          data: {
            organizationId: organization.id,
            recipientMembershipId: membership.id,
            outboxEventId: otherEvent.id,
            expiresAt: new Date('2027-12-12T10:00:00.000Z'),
          },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });

      await prisma.notificationPreference.create({
        data: {
          organizationId: organization.id,
          membershipId: membership.id,
          category: 'DELIVERY',
          inAppEnabled: false,
        },
      });
      await expect(
        prisma.notificationPreference.create({
          data: {
            organizationId: organization.id,
            membershipId: membership.id,
            category: 'DELIVERY',
            inAppEnabled: true,
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
      await expect(
        prisma.notificationPreference.create({
          data: {
            organizationId: organization.id,
            membershipId: otherMembership.id,
            category: 'DELIVERY',
          },
        }),
      ).rejects.toMatchObject({ code: 'P2003' });
      const defaultPreference = await prisma.notificationPreference.create({
        data: {
          organizationId: organization.id,
          membershipId: membership.id,
          category: 'ORDERS',
        },
      });
      expect(defaultPreference.inAppEnabled).toBe(true);

      const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
        SELECT indexname FROM pg_indexes
        WHERE schemaname = current_schema() AND tablename = 'notifications'
      `;
      expect(indexes.map((index) => index.indexname)).toEqual(
        expect.arrayContaining([
          'notifications_organizationId_recipientMembershipId_outboxEventI',
          'notifications_organizationId_recipientMembershipId_readAt_creat',
          'notifications_organizationId_recipientMembershipId_archivedAt_c',
          'notifications_expiresAt_idx',
        ]),
      );
      expect(notification.recipientMembershipId).toBe(membership.id);
    } finally {
      await database.dispose();
    }
  }, 120_000);
});
