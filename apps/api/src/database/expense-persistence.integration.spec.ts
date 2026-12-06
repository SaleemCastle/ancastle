import { randomUUID } from 'node:crypto';
import { temporaryDatabase } from '../test/temporary-database.js';

describe('expense persistence integrity (isolated PostgreSQL)', () => {
  const databasePromise = temporaryDatabase();
  let database: Awaited<typeof databasePromise>;

  beforeAll(async () => {
    database = await databasePromise;
  }, 120_000);

  afterAll(async () => {
    await database?.dispose();
  });

  it('keeps exact JMD amounts and derives payment state from immutable events', async () => {
    const db = database.prisma;
    const org = await db.organization.create({
      data: { name: 'Expense tests', slug: randomUUID() },
    });
    const user = await db.user.create({
      data: { email: `${randomUUID()}@example.com`, passwordHash: 'unused' },
    });
    const member = await db.organizationMembership.create({
      data: { organizationId: org.id, userId: user.id, role: 'ADMIN' },
    });
    const farm = await db.farm.create({
      data: { organizationId: org.id, code: 'F1', name: 'Farm one' },
    });
    const category = await db.expenseCategory.create({
      data: { organizationId: org.id, name: 'Feed purchase' },
    });
    const expense = await db.expense.create({
      data: {
        organizationId: org.id,
        farmId: farm.id,
        categoryId: category.id,
        recordedByMembershipId: member.id,
        attribution: 'FARM',
        occurredOn: new Date('2026-12-01T00:00:00Z'),
        amount: '99999999999999999999999999999999.99',
        description: 'Purchase at receipt',
      },
    });
    expect(expense.amount.toFixed(2)).toBe(
      '99999999999999999999999999999999.99',
    );

    await expect(
      db.expense.create({
        data: {
          organizationId: org.id,
          categoryId: category.id,
          farmId: farm.id,
          recordedByMembershipId: member.id,
          attribution: 'SHARED_UNALLOCATED',
          occurredOn: new Date('2026-12-01T00:00:00Z'),
          amount: '1.00',
          description: 'Invalid mixed attribution',
        },
      }),
    ).rejects.toThrow();

    await db.$transaction(async (tx) => {
      await tx.expense.update({
        where: { id: expense.id },
        data: { status: 'POSTED' },
      });
      await tx.expenseLifecycleEvent.create({
        data: {
          organizationId: org.id,
          expenseId: expense.id,
          actorMembershipId: member.id,
          type: 'POSTED',
        },
      });
    });
    const payment = await db.expensePaymentEvent.create({
      data: {
        organizationId: org.id,
        expenseId: expense.id,
        actorMembershipId: member.id,
        type: 'RECORDED',
        amount: '99999999999999999999999999999999.99',
        paymentDate: new Date('2026-12-02T00:00:00Z'),
        method: 'Bank transfer',
      },
    });
    await expect(
      db.expensePaymentEvent.create({
        data: {
          organizationId: org.id,
          expenseId: expense.id,
          actorMembershipId: member.id,
          type: 'RECORDED',
          amount: '0.01',
          paymentDate: new Date('2026-12-02T00:00:00Z'),
          method: 'Cash',
        },
      }),
    ).rejects.toThrow();
    await expect(
      db.expensePaymentEvent.update({
        where: { id: payment.id },
        data: { amount: '1.00' },
      }),
    ).rejects.toThrow();
    await expect(
      db.expense.update({
        where: { id: expense.id },
        data: { amount: '1.00' },
      }),
    ).rejects.toThrow();
  }, 120_000);

  it('retains shared expenses without assigning them to a farm', async () => {
    const db = database.prisma;
    const org = await db.organization.create({
      data: { name: 'Shared expense tests', slug: randomUUID() },
    });
    const user = await db.user.create({
      data: { email: `${randomUUID()}@example.com`, passwordHash: 'unused' },
    });
    const member = await db.organizationMembership.create({
      data: { organizationId: org.id, userId: user.id, role: 'ADMIN' },
    });
    const category = await db.expenseCategory.create({
      data: { organizationId: org.id, name: 'Shared cost' },
    });
    const shared = await db.expense.create({
      data: {
        organizationId: org.id,
        categoryId: category.id,
        recordedByMembershipId: member.id,
        attribution: 'SHARED_UNALLOCATED',
        occurredOn: new Date('2026-12-01T00:00:00Z'),
        amount: '125.50',
        description: 'Organization cost awaiting no allocation',
      },
    });
    expect(shared.farmId).toBeNull();
    expect(shared.attribution).toBe('SHARED_UNALLOCATED');
  }, 120_000);
});
