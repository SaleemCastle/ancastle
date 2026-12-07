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
import { ExpensesModule } from './expenses.module.js';

describe('Expense recording API (HTTP + isolated PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof temporaryDatabase>>;
  let app: INestApplication;
  let organizationId: string;
  let foreignOrganizationId: string;
  let categoryId: string;
  let foreignCategoryId: string;
  let supplierId: string;
  let farmId: string;
  let unassignedFarmId: string;
  let foreignFarmId: string;
  let receiptMovementId: string;
  let feedUsageId: string;
  let flockId: string;
  let adminToken: string;
  let managerToken: string;
  let staffToken: string;
  let adminMembershipId: string;
  let adminUserId: string;
  let staffMembershipId: string;
  let staffUserId: string;

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'expense-api-test-secret');
    database = await temporaryDatabase();
    const db = database.prisma;
    organizationId = randomUUID();
    foreignOrganizationId = randomUUID();
    adminUserId = randomUUID();
    const managerUserId = randomUUID();
    staffUserId = randomUUID();
    adminMembershipId = randomUUID();
    const managerMembershipId = randomUUID();
    staffMembershipId = randomUUID();
    const foreignAdminMembershipId = randomUUID();
    farmId = randomUUID();
    unassignedFarmId = randomUUID();
    foreignFarmId = randomUUID();

    await db.organization.createMany({
      data: [
        { id: organizationId, name: 'Expense API A', slug: organizationId },
        {
          id: foreignOrganizationId,
          name: 'Expense API B',
          slug: foreignOrganizationId,
        },
      ],
    });
    await db.user.createMany({
      data: [adminUserId, managerUserId, staffUserId].map((id) => ({
        id,
        email: `${id}@example.com`,
        passwordHash: 'unused',
      })),
    });
    await db.organizationMembership.createMany({
      data: [
        {
          id: adminMembershipId,
          organizationId,
          userId: adminUserId,
          role: 'ADMIN',
        },
        {
          id: managerMembershipId,
          organizationId,
          userId: managerUserId,
          role: 'MANAGER',
        },
        {
          id: staffMembershipId,
          organizationId,
          userId: staffUserId,
          role: 'STAFF',
        },
        {
          id: foreignAdminMembershipId,
          organizationId: foreignOrganizationId,
          userId: adminUserId,
          role: 'ADMIN',
        },
      ],
    });
    await db.farm.createMany({
      data: [
        { id: farmId, organizationId, code: 'F1', name: 'Assigned farm' },
        {
          id: unassignedFarmId,
          organizationId,
          code: 'F2',
          name: 'Unassigned farm',
        },
        {
          id: foreignFarmId,
          organizationId: foreignOrganizationId,
          code: 'F1',
          name: 'Foreign farm',
        },
      ],
    });
    await db.farmAccessAssignment.createMany({
      data: [managerMembershipId, staffMembershipId].map((membershipId) => ({
        organizationId,
        membershipId,
        farmId,
      })),
    });
    const category = await db.expenseCategory.create({
      data: { organizationId, name: 'Feed purchase' },
    });
    categoryId = category.id;
    const foreignCategory = await db.expenseCategory.create({
      data: { organizationId: foreignOrganizationId, name: 'Foreign category' },
    });
    foreignCategoryId = foreignCategory.id;
    const supplier = await db.supplier.create({
      data: { organizationId, code: 'SUP-001', name: 'Feed Supplier' },
    });
    supplierId = supplier.id;
    const inventoryItem = await db.inventoryItem.create({
      data: {
        organizationId,
        code: 'FEED-001',
        name: 'Layer feed',
        unit: 'KG',
        category: 'FEED',
      },
    });
    const receipt = await db.inventoryMovement.create({
      data: {
        organizationId,
        farmId,
        inventoryItemId: inventoryItem.id,
        actorUserId: adminUserId,
        quantity: '25.000',
        reason: 'RECEIPT',
        occurredAt: new Date('2026-12-01T00:00:00.000Z'),
      },
    });
    receiptMovementId = receipt.id;
    const flock = await db.flock.create({
      data: {
        organizationId,
        farmId,
        code: 'FL-001',
        name: 'Layer flock',
        placementDate: new Date('2026-11-01T00:00:00.000Z'),
        startingBirdCount: 100,
      },
    });
    flockId = flock.id;
    const usageMovement = await db.inventoryMovement.create({
      data: {
        organizationId,
        farmId,
        inventoryItemId: inventoryItem.id,
        actorUserId: adminUserId,
        quantity: '-2.500',
        reason: 'ISSUE',
        occurredAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    });
    const usage = await db.feedUsage.create({
      data: {
        organizationId,
        farmId,
        flockId,
        inventoryItemId: inventoryItem.id,
        actorUserId: adminUserId,
        inventoryMovementId: usageMovement.id,
        quantity: '2.500',
        occurredAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    });
    feedUsageId = usage.id;

    const testingModule = await Test.createTestingModule({
      imports: [DatabaseModule, ExpensesModule],
    })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    const tokenService = testingModule.get(TokenService);
    adminToken = await tokenService.createAccessToken(
      adminUserId,
      `${adminUserId}@example.com`,
    );
    managerToken = await tokenService.createAccessToken(
      managerUserId,
      `${managerUserId}@example.com`,
    );
    staffToken = await tokenService.createAccessToken(
      staffUserId,
      `${staffUserId}@example.com`,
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
    `/api/organizations/${organization}/expenses`;
  const bearer = (token: string) => `Bearer ${token}`;
  const createBody = () => ({
    categoryId,
    occurredOn: '2026-12-01',
    amount: '100.00',
    description: 'Feed purchase at receipt',
    reference: 'INV-1',
    supplierId,
    attribution: { scope: 'FARM', farmId },
    sourceReferences: [
      { type: 'INVENTORY_RECEIPT', inventoryMovementId: receiptMovementId },
    ],
  });

  it('records, edits, posts, pays, reverses, and voids with exact append-only history', async () => {
    const createKey = randomUUID();
    const created = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', createKey)
      .send(createBody())
      .expect(201);
    const expenseId = created.body.data.id as string;
    expect(created.body.data).toMatchObject({
      amount: '100.00',
      currency: 'JMD',
      status: 'DRAFT',
      paymentStatus: 'UNPAID',
      supplierId,
      attribution: { scope: 'FARM', farmId },
      sourceReferences: [
        { type: 'INVENTORY_RECEIPT', inventoryMovementId: receiptMovementId },
      ],
    });
    expect(created.body.data).not.toHaveProperty('organizationId');
    const replay = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', createKey)
      .send(createBody())
      .expect(201);
    expect(replay.body.data.id).toBe(expenseId);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send(createBody())
      .expect(409)
      .expect(({ body }) => {
        expect(body.error.code).toBe('EXPENSE_SOURCE_ALREADY_RECORDED');
      });

    await request(app.getHttpServer())
      .patch(`${basePath()}/${expenseId}/draft`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ amount: '125.25', reference: null })
      .expect(200)
      .expect(({ body }) => {
        expect(body.data.amount).toBe('125.25');
        expect(body.data.reference).toBeNull();
        expect(body.data.status).toBe('DRAFT');
      });

    await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/post`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({})
      .expect(201)
      .expect(({ body }) => {
        expect(body.data.status).toBe('POSTED');
        expect(
          body.data.events.map((event: { type: string }) => event.type),
        ).toEqual(['POSTED']);
      });

    const expenseCount = await database.prisma.expense.count({
      where: { organizationId },
    });
    const movementCount = await database.prisma.inventoryMovement.count({
      where: { organizationId },
    });
    const provenanceKey = randomUUID();
    const provenanceBody = {
      inventoryMovementId: receiptMovementId,
      feedUsageId,
    };
    const linked = await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/feed-usage-provenance`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', provenanceKey)
      .send(provenanceBody)
      .expect(201);
    expect(linked.body.data).toMatchObject({
      classification: 'QUANTITY_PROVENANCE_ONLY',
      inventoryMovementId: receiptMovementId,
      feedUsageId,
      flockId,
      quantity: '2.500',
      unit: 'KG',
      isReversed: false,
    });
    expect(linked.body.data).not.toHaveProperty('amount');
    const provenanceReplay = await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/feed-usage-provenance`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', provenanceKey)
      .send(provenanceBody)
      .expect(201);
    expect(provenanceReplay.body.data).toEqual(linked.body.data);
    await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/feed-usage-provenance`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send(provenanceBody)
      .expect(409)
      .expect(({ body }) => {
        expect(body.error.code).toBe('EXPENSE_PROVENANCE_ALREADY_LINKED');
      });
    const provenanceList = await request(app.getHttpServer())
      .get(`${basePath()}/${expenseId}/feed-usage-provenance`)
      .set('Authorization', bearer(staffToken))
      .expect(200);
    expect(provenanceList.body.data).toEqual([linked.body.data]);
    await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/feed-usage-provenance`)
      .set('Authorization', bearer(staffToken))
      .set('idempotency-key', randomUUID())
      .send(provenanceBody)
      .expect(403);
    expect(
      await database.prisma.expense.count({ where: { organizationId } }),
    ).toBe(expenseCount);
    expect(
      await database.prisma.inventoryMovement.count({
        where: { organizationId },
      }),
    ).toBe(movementCount);
    const expenseAfterLink = await database.prisma.expense.findFirstOrThrow({
      where: { organizationId, id: expenseId },
    });
    expect(expenseAfterLink.amount.toFixed(2)).toBe('125.25');
    const originalUsage = await database.prisma.feedUsage.findUniqueOrThrow({
      where: { id: feedUsageId },
    });
    const reversalMovement = await database.prisma.inventoryMovement.create({
      data: {
        organizationId,
        farmId,
        inventoryItemId: originalUsage.inventoryItemId,
        actorUserId: adminUserId,
        quantity: '2.500',
        reason: 'ADJUSTMENT',
        occurredAt: new Date('2026-12-03T00:00:00.000Z'),
      },
    });
    await database.prisma.feedUsage.create({
      data: {
        organizationId,
        farmId,
        flockId: originalUsage.flockId,
        inventoryItemId: originalUsage.inventoryItemId,
        actorUserId: adminUserId,
        inventoryMovementId: reversalMovement.id,
        quantity: originalUsage.quantity,
        reversesUsageId: originalUsage.id,
        occurredAt: reversalMovement.occurredAt,
      },
    });
    const reversedProvenance = await request(app.getHttpServer())
      .get(`${basePath()}/${expenseId}/feed-usage-provenance`)
      .set('Authorization', bearer(managerToken))
      .expect(200);
    expect(reversedProvenance.body.data[0].isReversed).toBe(true);

    const partial = await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/payments`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({
        amount: '50.00',
        paymentDate: '2026-12-02',
        method: 'Bank transfer',
        evidenceReference: 'BANK-001',
      })
      .expect(201);
    expect(partial.body.data.paymentStatus).toBe('PARTIALLY_PAID');
    const firstPaymentId = partial.body.data.paymentEvents[0].id as string;

    await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/payments`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ amount: '75.26', paymentDate: '2026-12-02', method: 'Cash' })
      .expect(409);

    const paid = await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/payments`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ amount: '75.25', paymentDate: '2026-12-03', method: 'Cash' })
      .expect(201);
    expect(paid.body.data.paymentStatus).toBe('PAID');
    const secondPayment = paid.body.data.paymentEvents.find(
      (event: { amount?: string }) => event.amount === '75.25',
    );
    await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/void`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ reason: 'Correct this purchase' })
      .expect(409);

    const reversed = await request(app.getHttpServer())
      .post(
        `${basePath()}/${expenseId}/payment-events/${secondPayment.id}/reverse`,
      )
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ reason: 'Entered against the wrong expense' })
      .expect(201);
    expect(reversed.body.data.paymentStatus).toBe('PARTIALLY_PAID');
    await request(app.getHttpServer())
      .post(
        `${basePath()}/${expenseId}/payment-events/${firstPaymentId}/reverse`,
      )
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ reason: 'Supplier payment was returned' })
      .expect(201)
      .expect(({ body }) => expect(body.data.paymentStatus).toBe('UNPAID'));

    const voided = await request(app.getHttpServer())
      .post(`${basePath()}/${expenseId}/void`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ reason: 'Correct this purchase' })
      .expect(201);
    expect(voided.body.data.status).toBe('VOIDED');
    expect(
      voided.body.data.events.map((event: { type: string }) => event.type),
    ).toEqual(['POSTED', 'VOIDED']);
    expect(voided.body.data.paymentEvents).toHaveLength(4);
    expect(voided.body.data.sourceReferences).toHaveLength(1);
  }, 120_000);

  it('keeps shared costs unallocated and limits farm expense visibility to assigned farms', async () => {
    const inaccessible = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(adminToken))
      .set('idempotency-key', randomUUID())
      .send({
        ...createBody(),
        attribution: { scope: 'FARM', farmId: unassignedFarmId },
        sourceReferences: [],
      })
      .expect(201);
    const shared = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({
        categoryId,
        occurredOn: '2026-12-04',
        amount: '20.00',
        description: 'Shared utilities',
        attribution: { scope: 'SHARED_UNALLOCATED' },
      })
      .expect(201);
    expect(shared.body.data.attribution).toEqual({
      scope: 'SHARED_UNALLOCATED',
    });

    const listed = await request(app.getHttpServer())
      .get(basePath())
      .set('Authorization', bearer(managerToken))
      .query({ page: 1, pageSize: 100, paymentStatus: 'UNPAID' })
      .expect(200);
    const listedIds = listed.body.data.map(
      (expense: { id: string }) => expense.id,
    );
    expect(listedIds).toContain(shared.body.data.id);
    expect(listedIds).not.toContain(inaccessible.body.data.id);
    await request(app.getHttpServer())
      .get(`${basePath()}/${inaccessible.body.data.id}`)
      .set('Authorization', bearer(managerToken))
      .expect(404);
  }, 120_000);

  it('enforces tenant and membership permissions, farm access, strict ownership, and idempotency keys', async () => {
    const localExpense = await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ ...createBody(), sourceReferences: [] })
      .expect(201);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(staffToken))
      .set('idempotency-key', randomUUID())
      .send({ ...createBody(), sourceReferences: [] })
      .expect(403);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .send({ ...createBody(), sourceReferences: [] })
      .expect(400);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ ...createBody(), organizationId: foreignOrganizationId })
      .expect(400);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({
        ...createBody(),
        categoryId: foreignCategoryId,
        sourceReferences: [],
      })
      .expect(404);
    await request(app.getHttpServer())
      .get(basePath(foreignOrganizationId))
      .set('Authorization', bearer(adminToken))
      .expect(200);
    await request(app.getHttpServer())
      .get(`${basePath()}/${localExpense.body.data.id}`)
      .set('Authorization', bearer(staffToken))
      .expect(200);
    await request(app.getHttpServer())
      .get(`${basePath()}/not-a-uuid`)
      .set('Authorization', bearer(managerToken))
      .expect(400);
    await request(app.getHttpServer()).get(basePath()).expect(401);
  }, 120_000);

  it('summarizes only posted costs with exact JMD totals and authorized farm scope', async () => {
    const db = database.prisma;
    const summaryCategory = await db.expenseCategory.create({
      data: { organizationId, name: `Summary ${randomUUID()}` },
    });
    const occurredOn = '2025-03-14';
    const sourceItem = await db.inventoryItem.create({
      data: {
        organizationId,
        code: `SUMMARY-${randomUUID()}`,
        name: 'Summary source feed',
        unit: 'KG',
        category: 'FEED',
      },
    });
    const sourceReferences: {
      type: 'INVENTORY_RECEIPT';
      inventoryMovementId: string;
    }[] = [];
    for (let index = 0; index < 2; index += 1) {
      const receipt = await db.inventoryMovement.create({
        data: {
          organizationId,
          farmId,
          inventoryItemId: sourceItem.id,
          actorUserId: adminUserId,
          quantity: '10.000',
          reason: 'RECEIPT',
          occurredAt: new Date(`${occurredOn}T00:00:00.000Z`),
        },
      });
      sourceReferences.push({
        type: 'INVENTORY_RECEIPT',
        inventoryMovementId: receipt.id,
      });
    }
    const createAndPost = async (
      token: string,
      amount: string,
      attribution:
        { scope: 'FARM'; farmId: string } | { scope: 'SHARED_UNALLOCATED' },
      references: typeof sourceReferences = [],
    ) => {
      const created = await request(app.getHttpServer())
        .post(basePath())
        .set('Authorization', bearer(token))
        .set('idempotency-key', randomUUID())
        .send({
          categoryId: summaryCategory.id,
          occurredOn,
          amount,
          description: 'Summary fixture',
          attribution,
          sourceReferences: references,
        })
        .expect(201);
      await request(app.getHttpServer())
        .post(`${basePath()}/${created.body.data.id}/post`)
        .set('Authorization', bearer(token))
        .set('idempotency-key', randomUUID())
        .send({})
        .expect(201);
      return created.body.data.id as string;
    };
    await createAndPost(adminToken, '900.00', {
      scope: 'FARM',
      farmId: unassignedFarmId,
    });
    const farmExpenseId = await createAndPost(
      managerToken,
      '100.25',
      { scope: 'FARM', farmId },
      sourceReferences,
    );
    await createAndPost(managerToken, '5.10', { scope: 'SHARED_UNALLOCATED' });
    const voidedExpenseId = await createAndPost(managerToken, '400.00', {
      scope: 'FARM',
      farmId,
    });
    await request(app.getHttpServer())
      .post(`${basePath()}/${voidedExpenseId}/void`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ reason: 'Duplicate summary fixture' })
      .expect(201);
    const firstPayment = await request(app.getHttpServer())
      .post(`${basePath()}/${farmExpenseId}/payments`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ amount: '10.00', paymentDate: occurredOn, method: 'Cash' })
      .expect(201);
    const firstPaymentId = firstPayment.body.data.paymentEvents.find(
      (event: { type: string }) => event.type === 'RECORDED',
    ).id as string;
    await request(app.getHttpServer())
      .post(`${basePath()}/${farmExpenseId}/payments`)
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ amount: '5.00', paymentDate: occurredOn, method: 'Cash' })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `${basePath()}/${farmExpenseId}/payment-events/${firstPaymentId}/reverse`,
      )
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({ reason: 'Duplicate payment fixture' })
      .expect(201);
    await request(app.getHttpServer())
      .post(basePath())
      .set('Authorization', bearer(managerToken))
      .set('idempotency-key', randomUUID())
      .send({
        categoryId: summaryCategory.id,
        occurredOn,
        amount: '999.00',
        description: 'Draft excluded from cost summary',
        attribution: { scope: 'FARM', farmId },
        sourceReferences: [],
      })
      .expect(201);

    const filters = {
      categoryId: summaryCategory.id,
      occurredFrom: occurredOn,
      occurredTo: occurredOn,
    };
    const managerSummary = await request(app.getHttpServer())
      .get(`${basePath()}/summary`)
      .set('Authorization', bearer(managerToken))
      .query(filters)
      .expect(200);
    expect(managerSummary.body.data).toMatchObject({
      currency: 'JMD',
      occurredFrom: occurredOn,
      occurredTo: occurredOn,
      totalPosted: '105.35',
      farmAttributedTotal: '100.25',
      sharedUnallocatedTotal: '5.10',
      byDate: [{ date: occurredOn, amount: '105.35' }],
      byCategory: [{ categoryId: summaryCategory.id, amount: '105.35' }],
      byFarm: [{ farmId, farmName: 'Assigned farm', amount: '100.25' }],
    });

    const staffSummary = await request(app.getHttpServer())
      .get(`${basePath()}/summary`)
      .set('Authorization', bearer(staffToken))
      .query(filters)
      .expect(200);
    expect(staffSummary.body.data.totalPosted).toBe('105.35');
    const organizationSummary = await request(app.getHttpServer())
      .get(`${basePath()}/summary`)
      .set('Authorization', bearer(adminToken))
      .query(filters)
      .expect(200);
    expect(organizationSummary.body.data).toMatchObject({
      totalPosted: '1005.35',
      farmAttributedTotal: '1000.25',
      sharedUnallocatedTotal: '5.10',
    });
    const foreignExpense = await request(app.getHttpServer())
      .post(basePath(foreignOrganizationId))
      .set('Authorization', bearer(adminToken))
      .set('idempotency-key', randomUUID())
      .send({
        categoryId: foreignCategoryId,
        occurredOn,
        amount: '8000.00',
        description: 'Foreign tenant summary fixture',
        attribution: { scope: 'FARM', farmId: foreignFarmId },
        sourceReferences: [],
      })
      .expect(201);
    await request(app.getHttpServer())
      .post(
        `${basePath(foreignOrganizationId)}/${foreignExpense.body.data.id}/post`,
      )
      .set('Authorization', bearer(adminToken))
      .set('idempotency-key', randomUUID())
      .send({})
      .expect(201);
    const isolatedSummary = await request(app.getHttpServer())
      .get(`${basePath()}/summary`)
      .set('Authorization', bearer(adminToken))
      .query({
        categoryId: foreignCategoryId,
        occurredFrom: occurredOn,
        occurredTo: occurredOn,
      })
      .expect(200);
    expect(isolatedSummary.body.data.totalPosted).toBe('0.00');
    const emptyCategory = await db.expenseCategory.create({
      data: { organizationId, name: `Empty ${randomUUID()}` },
    });
    const emptySummary = await request(app.getHttpServer())
      .get(`${basePath()}/summary`)
      .set('Authorization', bearer(adminToken))
      .query({ categoryId: emptyCategory.id })
      .expect(200);
    expect(emptySummary.body.data).toMatchObject({
      totalPosted: '0.00',
      farmAttributedTotal: '0.00',
      sharedUnallocatedTotal: '0.00',
      byDate: [],
      byCategory: [],
      byFarm: [],
    });
    const farmSummary = await request(app.getHttpServer())
      .get(`${basePath()}/summary`)
      .set('Authorization', bearer(managerToken))
      .query({ ...filters, farmId })
      .expect(200);
    expect(farmSummary.body.data).toMatchObject({
      totalPosted: '100.25',
      farmAttributedTotal: '100.25',
      sharedUnallocatedTotal: '0.00',
    });
    await request(app.getHttpServer())
      .get(`${basePath()}/summary`)
      .set('Authorization', bearer(managerToken))
      .query({ ...filters, occurredFrom: 'not-a-date' })
      .expect(400);
    await request(app.getHttpServer()).get(`${basePath()}/summary`).expect(401);
  }, 120_000);

  it('rejects previously issued staff tokens after membership, user, or organization deactivation', async () => {
    const db = database.prisma;
    await db.organizationMembership.update({
      where: { id: staffMembershipId },
      data: { isActive: false },
    });
    await request(app.getHttpServer())
      .get(basePath())
      .set('Authorization', bearer(staffToken))
      .expect(403);
    await db.organizationMembership.update({
      where: { id: staffMembershipId },
      data: { isActive: true },
    });

    await db.user.update({
      where: { id: staffUserId },
      data: { isActive: false },
    });
    await request(app.getHttpServer())
      .get(basePath())
      .set('Authorization', bearer(staffToken))
      .expect(401);
    await db.user.update({
      where: { id: staffUserId },
      data: { isActive: true },
    });

    await db.organization.update({
      where: { id: organizationId },
      data: { isActive: false },
    });
    await request(app.getHttpServer())
      .get(basePath())
      .set('Authorization', bearer(staffToken))
      .expect(403);
  }, 120_000);
});
