import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { HttpExceptionFilter } from '../../common/filters/http-exception.filter.js';
import { DatabaseModule } from '../../database/database.module.js';
import { PrismaService } from '../../database/prisma.service.js';
import { temporaryDatabase } from '../../test/temporary-database.js';
import { TokenService } from '../auth/token.service.js';
import { DeliveryDirectoryModule } from './delivery-directory.module.js';

describe('M8-04 delivery directory API (isolated PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let app: INestApplication;
  let organizationId: string;
  let foreignOrganizationId: string;
  let adminId: string;
  let managerId: string;
  let staffId: string;
  let targetId: string;
  let foreignMemberId: string;
  let inactiveMemberId: string;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'm8-04-directory-test-secret');
    database = await temporaryDatabase();
    const db = database.prisma;
    organizationId = randomUUID();
    foreignOrganizationId = randomUUID();
    adminId = randomUUID();
    managerId = randomUUID();
    staffId = randomUUID();
    targetId = randomUUID();
    foreignMemberId = randomUUID();
    inactiveMemberId = randomUUID();
    await db.organization.createMany({
      data: [
        {
          id: organizationId,
          name: 'Delivery A',
          slug: `delivery-${organizationId}`,
        },
        {
          id: foreignOrganizationId,
          name: 'Delivery B',
          slug: `delivery-${foreignOrganizationId}`,
        },
      ],
    });
    const users = [
      adminId,
      managerId,
      staffId,
      targetId,
      foreignMemberId,
      inactiveMemberId,
    ];
    await db.user.createMany({
      data: users.map((id) => ({
        id,
        email: `${id}@example.test`,
        passwordHash: 'unused',
        isActive: id !== inactiveMemberId,
      })),
    });
    await db.organizationMembership.createMany({
      data: [
        { id: randomUUID(), organizationId, userId: adminId, role: 'ADMIN' },
        {
          id: randomUUID(),
          organizationId,
          userId: managerId,
          role: 'MANAGER',
        },
        { id: randomUUID(), organizationId, userId: staffId, role: 'STAFF' },
        {
          id: randomUUID(),
          organizationId,
          userId: targetId,
          role: 'STAFF',
          displayName: 'Delivery Driver',
        },
        {
          id: randomUUID(),
          organizationId: foreignOrganizationId,
          userId: foreignMemberId,
          role: 'STAFF',
        },
        {
          id: randomUUID(),
          organizationId,
          userId: inactiveMemberId,
          role: 'STAFF',
          isActive: false,
        },
      ],
    });

    const testingModule = await Test.createTestingModule({
      imports: [DatabaseModule, DeliveryDirectoryModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    const tokenService = testingModule.get(TokenService);
    adminToken = await tokenService.createAccessToken(
      adminId,
      `${adminId}@example.test`,
    );
    managerToken = await tokenService.createAccessToken(
      managerId,
      `${managerId}@example.test`,
    );
    staffToken = await tokenService.createAccessToken(
      staffId,
      `${staffId}@example.test`,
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

  const driversPath = () =>
    `/api/organizations/${organizationId}/delivery-drivers`;
  const vehiclesPath = (orgId = organizationId) =>
    `/api/organizations/${orgId}/delivery-vehicles`;
  const bearer = (token: string) => `Bearer ${token}`;

  it('limits driver management to managers and registers only active same-organization members', async () => {
    await request(app.getHttpServer()).get(driversPath()).expect(401);
    const created = await request(app.getHttpServer())
      .post(driversPath())
      .set('Authorization', bearer(adminToken))
      .send({ userId: targetId })
      .expect(201);
    expect(created.body.data).toMatchObject({
      userId: targetId,
      displayName: 'Delivery Driver',
      membershipActive: true,
      isAvailable: true,
      isActive: true,
    });

    await request(app.getHttpServer())
      .get(driversPath())
      .set('Authorization', bearer(staffToken))
      .expect(200)
      .expect(({ body }) => expect(body.meta.totalItems).toBe(1));
    await request(app.getHttpServer())
      .post(driversPath())
      .set('Authorization', bearer(staffToken))
      .send({ userId: staffId })
      .expect(403);
    await request(app.getHttpServer())
      .post(driversPath())
      .set('Authorization', bearer(managerToken))
      .send({ userId: foreignMemberId })
      .expect(404);
    await request(app.getHttpServer())
      .post(driversPath())
      .set('Authorization', bearer(managerToken))
      .send({ userId: inactiveMemberId })
      .expect(404);
    await request(app.getHttpServer())
      .post(driversPath())
      .set('Authorization', bearer(adminToken))
      .send({ userId: staffId, organizationId: foreignOrganizationId })
      .expect(400);
    await request(app.getHttpServer())
      .post(driversPath())
      .set('Authorization', bearer(adminToken))
      .send({ userId: targetId })
      .expect(409);

    await request(app.getHttpServer())
      .patch(`${driversPath()}/${targetId}`)
      .set('Authorization', bearer(managerToken))
      .send({ isAvailable: false })
      .expect(200)
      .expect(({ body }) => expect(body.data.isAvailable).toBe(false));
    await request(app.getHttpServer())
      .patch(`${driversPath()}/${targetId}`)
      .set('Authorization', bearer(staffToken))
      .send({ isActive: false })
      .expect(403);
    await request(app.getHttpServer())
      .patch(`${driversPath()}/${targetId}`)
      .set('Authorization', bearer(managerToken))
      .send({ isActive: false })
      .expect(200)
      .expect(({ body }) =>
        expect(body.data).toMatchObject({
          isActive: false,
          isAvailable: false,
        }),
      );
    await request(app.getHttpServer())
      .patch(`${driversPath()}/${targetId}`)
      .set('Authorization', bearer(managerToken))
      .send({ isActive: true })
      .expect(200)
      .expect(({ body }) =>
        expect(body.data).toMatchObject({ isActive: true, isAvailable: false }),
      );
    await request(app.getHttpServer())
      .get(`${driversPath()}/${foreignMemberId}`)
      .set('Authorization', bearer(adminToken))
      .expect(404);
    await request(app.getHttpServer())
      .get(`${driversPath()}/not-a-uuid`)
      .set('Authorization', bearer(adminToken))
      .expect(400);
  });

  it('keeps vehicle records tenant-scoped and preserves exact optional capacity', async () => {
    const created = await request(app.getHttpServer())
      .post(vehiclesPath())
      .set('Authorization', bearer(managerToken))
      .send({
        registrationCode: '  ab-123  ',
        make: 'Isuzu',
        model: 'NPR',
        capacity: { quantity: '999999999999999.999', unit: 'KG' },
      })
      .expect(201);
    const vehicleId = created.body.data.id as string;
    expect(created.body.data).toMatchObject({
      registrationCode: 'AB-123',
      capacity: { quantity: '999999999999999.999', unit: 'KG' },
    });

    await request(app.getHttpServer())
      .post(vehiclesPath(foreignOrganizationId))
      .set('Authorization', bearer(adminToken))
      .send({
        registrationCode: 'FOREIGN',
        make: null,
        model: null,
        capacity: null,
      })
      .expect(403);
    await request(app.getHttpServer())
      .get(`${vehiclesPath()}/${vehicleId}`)
      .set('Authorization', bearer(staffToken))
      .expect(200);
    await request(app.getHttpServer())
      .patch(`${vehiclesPath()}/${vehicleId}`)
      .set('Authorization', bearer(staffToken))
      .send({ isActive: false })
      .expect(403);

    const foreignVehicle = await database.prisma.deliveryVehicle.create({
      data: {
        organizationId: foreignOrganizationId,
        registrationCode: 'FOREIGN',
      },
    });
    await request(app.getHttpServer())
      .get(`${vehiclesPath()}/${foreignVehicle.id}`)
      .set('Authorization', bearer(adminToken))
      .expect(404);

    await request(app.getHttpServer())
      .patch(`${vehiclesPath()}/${vehicleId}`)
      .set('Authorization', bearer(managerToken))
      .send({ capacity: { quantity: '1.375', unit: 'KG' } })
      .expect(200)
      .expect(({ body }) =>
        expect(body.data.capacity).toEqual({ quantity: '1.375', unit: 'KG' }),
      );
    await request(app.getHttpServer())
      .patch(`${vehiclesPath()}/${vehicleId}`)
      .set('Authorization', bearer(managerToken))
      .send({ capacity: null })
      .expect(200)
      .expect(({ body }) => expect(body.data.capacity).toBeNull());
    await request(app.getHttpServer())
      .patch(`${vehiclesPath()}/${vehicleId}`)
      .set('Authorization', bearer(managerToken))
      .send({ isActive: false })
      .expect(200)
      .expect(({ body }) =>
        expect(body.data).toMatchObject({
          isActive: false,
          isAvailable: false,
        }),
      );
    await request(app.getHttpServer())
      .patch(`${vehiclesPath()}/${vehicleId}`)
      .set('Authorization', bearer(managerToken))
      .send({ isActive: true })
      .expect(200)
      .expect(({ body }) =>
        expect(body.data).toMatchObject({ isActive: true, isAvailable: false }),
      );
    await request(app.getHttpServer())
      .post(vehiclesPath())
      .set('Authorization', bearer(adminToken))
      .send({
        registrationCode: 'AB-123',
        make: null,
        model: null,
        capacity: null,
      })
      .expect(409);
    await request(app.getHttpServer())
      .post(vehiclesPath())
      .set('Authorization', bearer(adminToken))
      .send({ registrationCode: 'B-101' })
      .expect(201)
      .expect(({ body }) => expect(body.data.capacity).toBeNull());
    await request(app.getHttpServer())
      .post(vehiclesPath())
      .set('Authorization', bearer(adminToken))
      .send({
        registrationCode: 'INVALID',
        make: null,
        model: null,
        capacity: { quantity: '0', unit: 'KG' },
      })
      .expect(400);
  });

  it('enforces membership ownership, paired capacity, and available assignment resources in PostgreSQL', async () => {
    await expect(
      database.prisma.deliveryDriver.create({
        data: { organizationId, userId: foreignMemberId },
      }),
    ).rejects.toThrow();

    await expect(
      database.prisma.$executeRaw`
        INSERT INTO delivery_vehicles
          (id, "organizationId", "registrationCode", capacity, "capacityUnit", "updatedAt")
        VALUES (${randomUUID()}::uuid, ${organizationId}::uuid, 'BAD-CAPACITY', 10, NULL, now())
      `,
    ).rejects.toThrow();

    const userId = randomUUID();
    await database.prisma.user.create({
      data: {
        id: userId,
        email: `${userId}@example.test`,
        passwordHash: 'unused',
      },
    });
    await database.prisma.organizationMembership.create({
      data: { organizationId, userId, role: 'STAFF' },
    });
    await database.prisma.deliveryDriver.create({
      data: { organizationId, userId, isAvailable: false },
    });
    const farm = await database.prisma.farm.create({
      data: { organizationId, code: 'DELIVERY', name: 'Delivery farm' },
    });
    await expect(
      database.prisma.deliveryRun.create({
        data: {
          organizationId,
          farmId: farm.id,
          scheduledDate: new Date('2026-12-20T00:00:00.000Z'),
          assignedDriverUserId: userId,
        },
      }),
    ).rejects.toThrow();
  });
});
