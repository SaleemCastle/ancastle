import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DatabaseModule } from '../../database/database.module.js';
import { PrismaService } from '../../database/prisma.service.js';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter.js';
import { RedisService } from '../../infrastructure/redis/redis.service.js';
import {
  NotificationChannel,
  NotificationEventType,
  NotificationJobStatus,
  NotificationSeverity,
  NotificationSourceType,
} from '../../generated/prisma/client.js';
import { temporaryDatabase } from '../../test/temporary-database.js';
import { TokenService } from '../auth/token.service.js';
import { NotificationsModule } from './notifications.module.js';

describe('Notification inbox API (isolated PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let app: INestApplication;
  let organizationId: string;
  let foreignOrganizationId: string;
  let farmId: string;
  let notificationId: string;
  let farmNotificationId: string;
  let foreignNotificationId: string;
  let staffUserId: string;
  let staffToken: string;
  let staffMembershipId: string;
  let foreignMembershipId: string;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'notification-inbox-test-secret');
    vi.stubEnv('NOTIFICATION_WORKER_ENABLED', 'false');
    database = await temporaryDatabase();
    const db = database.prisma;
    organizationId = randomUUID();
    foreignOrganizationId = randomUUID();
    farmId = randomUUID();
    const userId = randomUUID();
    staffUserId = userId;
    const foreignUserId = randomUUID();
    staffMembershipId = randomUUID();
    foreignMembershipId = randomUUID();

    await db.organization.createMany({
      data: [
        { id: organizationId, name: 'Notification A', slug: organizationId },
        {
          id: foreignOrganizationId,
          name: 'Notification B',
          slug: foreignOrganizationId,
        },
      ],
    });
    await db.user.createMany({
      data: [
        {
          id: userId,
          email: `notification-${userId}@example.com`,
          passwordHash: 'unused',
        },
        {
          id: foreignUserId,
          email: `notification-${foreignUserId}@example.com`,
          passwordHash: 'unused',
        },
      ],
    });
    await db.organizationMembership.createMany({
      data: [
        {
          id: staffMembershipId,
          organizationId,
          userId,
          role: 'STAFF',
        },
        {
          id: foreignMembershipId,
          organizationId: foreignOrganizationId,
          userId: foreignUserId,
          role: 'ADMIN',
        },
      ],
    });
    await db.farm.create({
      data: {
        id: farmId,
        organizationId,
        name: 'Assigned notification farm',
        code: 'NOTIFY',
      },
    });
    await db.farmAccessAssignment.create({
      data: {
        organizationId,
        farmId,
        membershipId: staffMembershipId,
      },
    });

    notificationId = await createNotification(db, {
      organizationId,
      membershipId: staffMembershipId,
      eventType: NotificationEventType.ORDER_CONFIRMED,
      sourceType: NotificationSourceType.ORDER_EVENT,
      farmId: null,
    });
    farmNotificationId = await createNotification(db, {
      organizationId,
      membershipId: staffMembershipId,
      eventType: NotificationEventType.DELIVERY_DISPATCHED,
      sourceType: NotificationSourceType.DELIVERY_EVENT,
      farmId,
    });
    foreignNotificationId = await createNotification(db, {
      organizationId: foreignOrganizationId,
      membershipId: foreignMembershipId,
      eventType: NotificationEventType.ORDER_CONFIRMED,
      sourceType: NotificationSourceType.ORDER_EVENT,
      farmId: null,
    });

    const testingModule = await Test.createTestingModule({
      imports: [DatabaseModule, NotificationsModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(RedisService)
      .useValue({})
      .compile();
    const tokenService = testingModule.get(TokenService);
    staffToken = await tokenService.createAccessToken(
      userId,
      `notification-${userId}@example.com`,
    );
    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await database?.dispose();
    vi.unstubAllEnvs();
  });

  const basePath = (organization = organizationId) =>
    `/api/organizations/${organization}`;
  const bearer = () => `Bearer ${staffToken}`;

  it('lists only the recipient’s accessible sources and supports idempotent read transitions', async () => {
    const list = await request(app.getHttpServer())
      .get(`${basePath()}/notifications?page=1&pageSize=20&unreadOnly=true`)
      .set('Authorization', bearer())
      .expect(200);

    expect(list.body.meta).toMatchObject({
      page: 1,
      pageSize: 20,
      totalItems: 2,
      totalPages: 1,
    });
    expect(
      list.body.data.map((item: { id: string }) => item.id).sort(),
    ).toEqual([notificationId, farmNotificationId].sort());
    expect(list.body.data[0]).not.toHaveProperty('organizationId');
    expect(list.body.data[0]).not.toHaveProperty('recipientMembershipId');

    const category = await request(app.getHttpServer())
      .get(`${basePath()}/notifications?category=ORDERS`)
      .set('Authorization', bearer())
      .expect(200);
    expect(category.body.meta.totalItems).toBe(1);
    expect(category.body.data[0].id).toBe(notificationId);

    const secondPage = await request(app.getHttpServer())
      .get(`${basePath()}/notifications?page=2&pageSize=1`)
      .set('Authorization', bearer())
      .expect(200);
    expect(secondPage.body.meta).toMatchObject({
      page: 2,
      pageSize: 1,
      totalItems: 2,
      totalPages: 2,
    });
    expect(secondPage.body.data).toHaveLength(1);

    const readPath = `${basePath()}/notifications/${notificationId}/read`;
    const firstRead = await request(app.getHttpServer())
      .post(readPath)
      .set('Authorization', bearer())
      .send({})
      .expect(200);
    const replayRead = await request(app.getHttpServer())
      .post(readPath)
      .set('Authorization', bearer())
      .send({})
      .expect(200);
    expect(firstRead.body.data.readAt).toBe(replayRead.body.data.readAt);

    const unread = await request(app.getHttpServer())
      .post(`${basePath()}/notifications/${notificationId}/unread`)
      .set('Authorization', bearer())
      .send({})
      .expect(200);
    expect(unread.body.data.readAt).toBeNull();

    const count = await request(app.getHttpServer())
      .get(`${basePath()}/notifications/unread-count`)
      .set('Authorization', bearer())
      .expect(200);
    expect(count.body.data.unreadCount).toBe(2);

    const bulk = await request(app.getHttpServer())
      .post(`${basePath()}/notifications/read`)
      .set('Authorization', bearer())
      .send({})
      .expect(200);
    expect(bulk.body.data.updatedCount).toBe(2);
    const bulkReplay = await request(app.getHttpServer())
      .post(`${basePath()}/notifications/read`)
      .set('Authorization', bearer())
      .send({})
      .expect(200);
    expect(bulkReplay.body.data.updatedCount).toBe(0);
  });

  it('returns enabled defaults and stores preferences only for the verified membership', async () => {
    const defaults = await request(app.getHttpServer())
      .get(`${basePath()}/notification-preferences`)
      .set('Authorization', bearer())
      .expect(200);
    expect(defaults.body.data).toHaveLength(7);
    expect(
      defaults.body.data.map(
        (preference: { category: string }) => preference.category,
      ),
    ).toContain('INVENTORY');
    expect(
      defaults.body.data.every(
        (preference: { inAppEnabled: boolean; updatedAt: string | null }) =>
          preference.inAppEnabled && preference.updatedAt === null,
      ),
    ).toBe(true);

    const updated = await request(app.getHttpServer())
      .patch(`${basePath()}/notification-preferences/EXPENSES`)
      .set('Authorization', bearer())
      .send({ inAppEnabled: false })
      .expect(200);
    expect(updated.body.data).toMatchObject({
      category: 'EXPENSES',
      inAppEnabled: false,
    });
    expect(updated.body.data.updatedAt).toEqual(expect.any(String));

    const repeated = await request(app.getHttpServer())
      .patch(`${basePath()}/notification-preferences/EXPENSES`)
      .set('Authorization', bearer())
      .send({ inAppEnabled: false })
      .expect(200);
    expect(repeated.body.data.inAppEnabled).toBe(false);

    const persisted = await database.prisma.notificationPreference.findMany({
      where: { organizationId, membershipId: staffMembershipId },
    });
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.membershipId).toBe(staffMembershipId);
  });

  it('hides foreign and newly inaccessible farm notifications on reads and writes', async () => {
    await request(app.getHttpServer())
      .post(`${basePath()}/notifications/${foreignNotificationId}/read`)
      .set('Authorization', bearer())
      .send({})
      .expect(404);

    await database.prisma.farmAccessAssignment.updateMany({
      where: { organizationId, farmId, membershipId: staffMembershipId },
      data: { isActive: false },
    });

    const list = await request(app.getHttpServer())
      .get(`${basePath()}/notifications`)
      .set('Authorization', bearer())
      .expect(200);
    expect(list.body.data.map((item: { id: string }) => item.id)).not.toContain(
      farmNotificationId,
    );

    await request(app.getHttpServer())
      .post(`${basePath()}/notifications/${farmNotificationId}/read`)
      .set('Authorization', bearer())
      .send({})
      .expect(404);
  });

  it('rejects unauthenticated, malformed, and foreign-organization requests', async () => {
    await request(app.getHttpServer())
      .get(`${basePath()}/notifications`)
      .expect(401);

    await request(app.getHttpServer())
      .get(`${basePath()}/notifications?unreadOnly=maybe`)
      .set('Authorization', bearer())
      .expect(400);

    await request(app.getHttpServer())
      .get(`${basePath(foreignOrganizationId)}/notifications`)
      .set('Authorization', bearer())
      .expect(403);

    await request(app.getHttpServer())
      .patch(`${basePath()}/notification-preferences/UNKNOWN`)
      .set('Authorization', bearer())
      .send({ inAppEnabled: false })
      .expect(400);

    await request(app.getHttpServer())
      .patch(`${basePath()}/notification-preferences/EXPENSES`)
      .set('Authorization', bearer())
      .send({ inAppEnabled: false, membershipId: foreignMembershipId })
      .expect(400);

    await database.prisma.organizationMembership.update({
      where: { organizationId_userId: { organizationId, userId: staffUserId } },
      data: { isActive: false },
    });
    await request(app.getHttpServer())
      .get(`${basePath()}/notifications`)
      .set('Authorization', bearer())
      .expect(403);
  });
});

async function createNotification(
  database: PrismaService,
  input: {
    organizationId: string;
    membershipId: string;
    eventType: NotificationEventType;
    sourceType: NotificationSourceType;
    farmId: string | null;
  },
): Promise<string> {
  const sourceId = randomUUID();
  const event = await database.notificationOutboxEvent.create({
    data: {
      organizationId: input.organizationId,
      farmId: input.farmId,
      eventType: input.eventType,
      severity:
        input.eventType === NotificationEventType.ORDER_CONFIRMED
          ? NotificationSeverity.ACTION_REQUIRED
          : NotificationSeverity.INFORMATIONAL,
      sourceType: input.sourceType,
      sourceId,
      deduplicationKey: randomUUID(),
      occurredAt: new Date(),
      status: NotificationJobStatus.COMPLETED,
      processedAt: new Date(),
    },
  });
  const notification = await database.notification.create({
    data: {
      organizationId: input.organizationId,
      recipientMembershipId: input.membershipId,
      outboxEventId: event.id,
      channel: NotificationChannel.IN_APP,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  });
  return notification.id;
}
