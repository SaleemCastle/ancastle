import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DatabaseModule } from '../../database/database.module.js';
import { PrismaService } from '../../database/prisma.service.js';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter.js';
import { temporaryDatabase } from '../../test/temporary-database.js';
import { TokenService } from '../auth/token.service.js';
import { ExpenseCategoriesModule } from './expense-categories.module.js';

describe('Expense category API (isolated PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let app: INestApplication;
  let organizationId: string;
  let foreignOrganizationId: string;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;
  let adminMembershipId: string;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'expense-category-test-secret');
    database = await temporaryDatabase();
    const db = database.prisma;
    organizationId = randomUUID();
    foreignOrganizationId = randomUUID();
    const users = {
      admin: randomUUID(),
      manager: randomUUID(),
      staff: randomUUID(),
    };
    adminMembershipId = randomUUID();
    const managerMembershipId = randomUUID();
    const staffMembershipId = randomUUID();
    const adminForeignMembershipId = randomUUID();

    await db.organization.createMany({
      data: [
        {
          id: organizationId,
          name: 'Expense Category A',
          slug: organizationId,
        },
        {
          id: foreignOrganizationId,
          name: 'Expense Category B',
          slug: foreignOrganizationId,
        },
      ],
    });
    await db.user.createMany({
      data: Object.entries(users).map(([name, id]) => ({
        id,
        email: `${name}-${id}@example.com`,
        passwordHash: 'unused',
      })),
    });
    await db.organizationMembership.createMany({
      data: [
        {
          id: adminMembershipId,
          organizationId,
          userId: users.admin,
          role: 'ADMIN',
        },
        {
          id: managerMembershipId,
          organizationId,
          userId: users.manager,
          role: 'MANAGER',
        },
        {
          id: staffMembershipId,
          organizationId,
          userId: users.staff,
          role: 'STAFF',
        },
        {
          id: adminForeignMembershipId,
          organizationId: foreignOrganizationId,
          userId: users.admin,
          role: 'ADMIN',
        },
      ],
    });

    const testingModule = await Test.createTestingModule({
      imports: [DatabaseModule, ExpenseCategoriesModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    const tokenService = testingModule.get(TokenService);
    adminToken = await tokenService.createAccessToken(
      users.admin,
      `${users.admin}@example.com`,
    );
    managerToken = await tokenService.createAccessToken(
      users.manager,
      `${users.manager}@example.com`,
    );
    staffToken = await tokenService.createAccessToken(
      users.staff,
      `${users.staff}@example.com`,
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
    `/api/organizations/${organization}/expense-categories`;
  const bearer = (token: string) => `Bearer ${token}`;

  it('seeds the approved defaults once per organization and isolates category lists', async () => {
    const response = await request(app.getHttpServer())
      .get(basePath())
      .set('Authorization', bearer(staffToken))
      .expect(200);
    expect(response.body.meta.totalItems).toBe(10);
    expect(
      response.body.data.every(
        (item: { isDefault: boolean }) => item.isDefault,
      ),
    ).toBe(true);
    expect(
      response.body.data.map((item: { name: string }) => item.name).sort(),
    ).toEqual(
      [
        'Equipment',
        'Feed',
        'Labour',
        'Livestock',
        'Maintenance',
        'Other',
        'Packaging',
        'Transport',
        'Utilities',
        'Veterinary',
      ].sort(),
    );
    expect(response.body.data[0]).not.toHaveProperty('organizationId');

    const foreignOrgResponse = await request(app.getHttpServer())
      .get(basePath(foreignOrganizationId))
      .set('Authorization', bearer(adminToken))
      .expect(200);
    expect(foreignOrgResponse.body.meta.totalItems).toBe(10);
    expect(
      foreignOrgResponse.body.data.map((item: { id: string }) => item.id),
    ).not.toContain(response.body.data[0].id);
  });

  it('supports idempotent custom creation and rejects key reuse with a new request', async () => {
    const key = randomUUID();
    const first = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', key)
      .send({ name: 'Irrigation' })
      .expect(201);
    expect(first.body.data).toMatchObject({
      name: 'Irrigation',
      isDefault: false,
      isActive: true,
    });

    const replay = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', key)
      .send({ name: 'Irrigation' })
      .expect(201);
    expect(replay.body.data.id).toBe(first.body.data.id);

    const conflict = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', key)
      .send({ name: 'Different payload' })
      .expect(409);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
  });

  it('updates and archives a category without deleting historical references', async () => {
    const created = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ name: 'Historical category' })
      .expect(201);
    const categoryId = created.body.data.id as string;
    const db = database.prisma;
    const farm = await db.farm.create({
      data: { organizationId, code: 'COST-FARM', name: 'Cost farm' },
    });
    await db.expense.create({
      data: {
        organizationId,
        farmId: farm.id,
        categoryId,
        recordedByMembershipId: adminMembershipId,
        attribution: 'FARM',
        occurredOn: new Date('2026-12-05T00:00:00Z'),
        amount: '10.00',
        description: 'Keep this category link',
      },
    });

    const updated = await request(app.getHttpServer())
      .patch(`${basePath()}/${categoryId}`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ name: 'Historical category renamed' })
      .expect(200);
    expect(updated.body.data.name).toBe('Historical category renamed');

    const archived = await request(app.getHttpServer())
      .post(`${basePath()}/${categoryId}/archive`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({})
      .expect(201);
    expect(archived.body.data.isActive).toBe(false);
    const retained = await db.expense.findFirstOrThrow({
      where: { organizationId, categoryId },
      include: { category: true },
    });
    expect(retained.category.name).toBe('Historical category renamed');
    expect(retained.category.isActive).toBe(false);
  });

  it('allows staff to read but not manage, validates command keys, and hides foreign IDs', async () => {
    const localCategory =
      await database.prisma.expenseCategory.findFirstOrThrow({
        where: { organizationId, defaultKey: 'FEED' },
      });
    await request(app.getHttpServer())
      .get(`${basePath()}/${localCategory.id}`)
      .set('Authorization', bearer(staffToken))
      .expect(200);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(staffToken))
      .set('idempotency-key', randomUUID())
      .send({ name: 'Staff category' })
      .expect(403);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .send({ name: 'Missing key' })
      .expect(400);

    const foreignCategory =
      await database.prisma.expenseCategory.findFirstOrThrow({
        where: { organizationId: foreignOrganizationId, defaultKey: 'FEED' },
      });
    const inaccessible = await request(app.getHttpServer())
      .get(`${basePath()}/${foreignCategory.id}`)
      .set('Authorization', bearer(adminToken))
      .expect(404);
    expect(inaccessible.body.error.code).toBe('EXPENSE_CATEGORY_NOT_FOUND');
    await request(app.getHttpServer()).get(basePath()).expect(401);
  });
});
