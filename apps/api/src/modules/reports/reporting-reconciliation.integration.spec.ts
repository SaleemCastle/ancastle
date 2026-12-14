import { randomUUID } from 'node:crypto';
import type {
  CreateExpenseInput,
  CreateOrderInput,
} from '@ancastle/validation';
import { temporaryDatabase } from '../../test/temporary-database.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { FarmAccessService } from '../authorization/farm-access.service.js';
import { OrganizationContext } from '../authorization/organization-context.js';
import { SalesOrdersService } from '../sales-orders/sales-orders.service.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { FarmReportsService } from './farm-reports.service.js';

function jamaicaDate(value = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Jamaica',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function shiftDate(value: string, days: number): string {
  const date = new Date(`${value}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe.skipIf(!process.env.DATABASE_URL)(
  'report reconciliation (isolated PostgreSQL)',
  () => {
    it('reconciles confirmed snapshots independently, applies Jamaica date bounds, and excludes foreign tenant data', async () => {
      const database = await temporaryDatabase();
      try {
        const prisma = database.prisma;
        const organization = await prisma.organization.create({
          data: {
            name: 'Report reconciliation',
            slug: `report-${randomUUID()}`,
          },
        });
        const user = await prisma.user.create({
          data: {
            email: `${randomUUID()}@example.com`,
            passwordHash: 'unused',
          },
        });
        const membership = await prisma.organizationMembership.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            role: 'MANAGER',
          },
        });
        const [accessibleFarm, inaccessibleFarm] = await Promise.all([
          prisma.farm.create({
            data: {
              organizationId: organization.id,
              code: 'ACCESS',
              name: 'Accessible',
            },
          }),
          prisma.farm.create({
            data: {
              organizationId: organization.id,
              code: 'HIDDEN',
              name: 'Hidden',
            },
          }),
        ]);
        await prisma.farmAccessAssignment.create({
          data: {
            organizationId: organization.id,
            membershipId: membership.id,
            farmId: accessibleFarm.id,
          },
        });
        const customer = await prisma.customer.create({
          data: {
            organizationId: organization.id,
            code: 'CUS-RECON',
            name: 'Reconciliation Customer',
            type: 'BUSINESS',
          },
        });
        const products = await Promise.all(
          [
            { code: 'BIRD-A', name: 'Bird A' },
            { code: 'BIRD-B', name: 'Bird B' },
          ].map(({ code, name }) =>
            prisma.salesProduct.create({
              data: {
                organizationId: organization.id,
                code,
                name,
                kind: 'POULTRY',
                unit: 'EACH',
              },
            }),
          ),
        );
        const context = new OrganizationContext(
          organization.id,
          membership.id,
          user.id,
          'MANAGER',
        );
        const orders = new SalesOrdersService(prisma);
        const orderInput = {
          customerId: customer.id,
          currency: 'JMD',
          terms: { saleType: 'CASH', creditTermDays: null },
          lines: [
            {
              productId: products[0]!.id,
              expectedProduct: { kind: 'POULTRY', unit: 'EACH' },
              quantity: '2',
              unitPrice: '10.0000',
            },
            {
              productId: products[1]!.id,
              expectedProduct: { kind: 'POULTRY', unit: 'EACH' },
              quantity: '3',
              unitPrice: '5.2500',
            },
          ],
        } satisfies CreateOrderInput;
        const confirmed = await orders.create(context, orderInput);
        await orders.confirm(context, confirmed.id, {
          expectedOrderVersion: 1,
        });

        const cancelled = await orders.create(context, {
          ...orderInput,
          lines: [
            { ...orderInput.lines[0]!, quantity: '10', unitPrice: '99.0000' },
          ],
        });
        await orders.confirm(context, cancelled.id, {
          expectedOrderVersion: 1,
        });
        await orders.cancel(context, cancelled.id, {
          expectedOrderVersion: 2,
          reason: 'Independent reconciliation fixture',
        });

        const foreignOrganization = await prisma.organization.create({
          data: {
            name: 'Foreign report tenant',
            slug: `foreign-report-${randomUUID()}`,
          },
        });
        const foreignMembership = await prisma.organizationMembership.create({
          data: {
            organizationId: foreignOrganization.id,
            userId: user.id,
            role: 'MANAGER',
          },
        });
        const foreignCustomer = await prisma.customer.create({
          data: {
            organizationId: foreignOrganization.id,
            code: 'CUS-FOREIGN',
            name: 'Foreign Customer',
            type: 'BUSINESS',
          },
        });
        const foreignProduct = await prisma.salesProduct.create({
          data: {
            organizationId: foreignOrganization.id,
            code: 'PRD-FOREIGN',
            name: 'Foreign Product',
            kind: 'POULTRY',
            unit: 'EACH',
          },
        });
        const foreignContext = new OrganizationContext(
          foreignOrganization.id,
          foreignMembership.id,
          user.id,
          'MANAGER',
        );
        const foreignOrder = await orders.create(foreignContext, {
          ...orderInput,
          customerId: foreignCustomer.id,
          lines: [
            {
              ...orderInput.lines[0]!,
              productId: foreignProduct.id,
              quantity: '100',
              unitPrice: '999.0000',
            },
          ],
        });
        await orders.confirm(foreignContext, foreignOrder.id, {
          expectedOrderVersion: 1,
        });

        const reports = new FarmReportsService(
          prisma,
          new FarmAccessService(prisma, new AuthorizationService()),
          {} as never,
        );
        const today = jamaicaDate();
        const result = await reports.salesPerformance(context, {
          fromDate: today,
          toDate: today,
          page: 1,
          pageSize: 20,
        });

        // Independently calculated: (2 × 10.00) + (3 × 5.25) = 35.75.
        // A second confirmed-then-cancelled order is a cancellation, not current confirmed value.
        expect(result.report.summary).toEqual({
          confirmedOrderCount: '1',
          cancelledOrderCount: '1',
          confirmedOrderValueJmd: '35.75',
          fulfilledValueJmd: '0.00',
        });
        expect(result.report.customers).toEqual([
          expect.objectContaining({
            customerId: customer.id,
            confirmedOrderCount: '1',
            confirmedOrderValueJmd: '35.75',
            fulfilledValueJmd: '0.00',
          }),
        ]);
        expect(result.report.products).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              productId: products[0]!.id,
              orderedQuantity: '2',
              confirmedOrderValueJmd: '20.00',
            }),
            expect.objectContaining({
              productId: products[1]!.id,
              orderedQuantity: '3',
              confirmedOrderValueJmd: '15.75',
            }),
          ]),
        );
        expect(JSON.stringify(result.report)).not.toContain('Foreign');
        expect(result.metadata).toMatchObject({
          dateMode: 'PERIOD',
          period: { fromDate: today, toDate: today },
          timeZone: 'America/Jamaica',
          consistentSnapshot: true,
        });

        const precedingDay = await reports.salesPerformance(context, {
          fromDate: shiftDate(today, -1),
          toDate: shiftDate(today, -1),
          page: 1,
          pageSize: 20,
        });
        expect(precedingDay.report.summary.confirmedOrderCount).toBe('0');
        expect(precedingDay.report.summary.confirmedOrderValueJmd).toBe('0.00');
        const noActivityDay = await reports.salesPerformance(context, {
          fromDate: shiftDate(today, 1),
          toDate: shiftDate(today, 1),
          page: 1,
          pageSize: 20,
        });
        expect(noActivityDay.report.summary.confirmedOrderCount).toBe('0');
        expect(noActivityDay.report.customers).toEqual([]);

        await expect(
          reports.inventory(context, inaccessibleFarm.id, 1, 20),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });

        const plans = await prisma.$queryRaw<Array<{ 'QUERY PLAN': unknown }>>`
          EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
          SELECT DISTINCT ON (e."orderId")
            e."orderId", e.action, e."createdAt", e."commercialChanges"->'after' AS snapshot
          FROM "order_events" e
          WHERE e."organizationId" = ${organization.id}::uuid
            AND e."commercialChanges"->'after' IS NOT NULL
          ORDER BY e."orderId", e."createdAt" DESC, e."orderVersion" DESC, e.id DESC
        `;
        expect(plans).toHaveLength(1);
        expect(JSON.stringify(plans[0]?.['QUERY PLAN'])).toContain('Plan');
      } finally {
        await database.dispose();
      }
    }, 120_000);

    it('reconciles posted farm and shared expense sources once, excluding drafts and voids', async () => {
      const database = await temporaryDatabase();
      try {
        const prisma = database.prisma;
        const organization = await prisma.organization.create({
          data: {
            name: 'Expense report reconciliation',
            slug: `expense-${randomUUID()}`,
          },
        });
        const user = await prisma.user.create({
          data: {
            email: `${randomUUID()}@example.com`,
            passwordHash: 'unused',
          },
        });
        const membership = await prisma.organizationMembership.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            role: 'MANAGER',
          },
        });
        const farm = await prisma.farm.create({
          data: {
            organizationId: organization.id,
            code: 'EXP-1',
            name: 'Expense Farm',
          },
        });
        await prisma.farmAccessAssignment.create({
          data: {
            organizationId: organization.id,
            membershipId: membership.id,
            farmId: farm.id,
          },
        });
        const category = await prisma.expenseCategory.create({
          data: {
            organizationId: organization.id,
            name: 'Independent fixture category',
          },
        });
        const context = new OrganizationContext(
          organization.id,
          membership.id,
          user.id,
          'MANAGER',
        );
        const authorization = new AuthorizationService();
        const farmAccess = new FarmAccessService(prisma, authorization);
        const expenses = new ExpensesService(prisma, authorization, farmAccess);
        const today = jamaicaDate();
        const record = async (
          amount: string,
          attribution: CreateExpenseInput['attribution'],
          description: string,
        ) => {
          const draft = await expenses.create(
            context,
            {
              categoryId: category.id,
              occurredOn: today,
              amount,
              description,
              attribution,
            },
            randomUUID(),
          );
          return draft;
        };
        const farmExpense = await record(
          '100.25',
          { scope: 'FARM', farmId: farm.id },
          'Farm cost',
        );
        await expenses.post(context, farmExpense.id, randomUUID());
        const sharedExpense = await record(
          '20.10',
          { scope: 'SHARED_UNALLOCATED' },
          'Shared cost',
        );
        await expenses.post(context, sharedExpense.id, randomUUID());
        await record(
          '700.00',
          { scope: 'FARM', farmId: farm.id },
          'Unposted draft',
        );
        const voided = await record(
          '300.00',
          { scope: 'FARM', farmId: farm.id },
          'Voided cost',
        );
        await expenses.post(context, voided.id, randomUUID());
        await expenses.void(
          context,
          voided.id,
          { reason: 'Exclude voided source from current cost' },
          randomUUID(),
        );

        await expenses.recordPayment(
          context,
          farmExpense.id,
          { amount: '60.00', paymentDate: today, method: 'cash' },
          randomUUID(),
        );
        const reversedPayment =
          await prisma.expensePaymentEvent.findFirstOrThrow({
            where: {
              organizationId: organization.id,
              expenseId: farmExpense.id,
              type: 'RECORDED',
            },
            select: { id: true },
          });
        await expenses.reversePayment(
          context,
          farmExpense.id,
          reversedPayment.id,
          { reason: 'Independent fixture correction' },
          randomUUID(),
        );
        await expenses.recordPayment(
          context,
          farmExpense.id,
          { amount: '25.00', paymentDate: today, method: 'cash' },
          randomUUID(),
        );

        const reports = new FarmReportsService(prisma, farmAccess, {} as never);
        const result = await reports.expensePerformance(context, {
          fromDate: today,
          toDate: today,
          page: 1,
          pageSize: 20,
        });

        expect(result.report.summary).toMatchObject({
          postedExpenseCount: '2',
          recognizedCostJmd: '120.35',
          farmAttributedCostJmd: '100.25',
          sharedUnallocatedCostJmd: '20.10',
          recordedCashPaymentsJmd: '25.00',
          undatedCashPaymentsJmd: '0.00',
          profitability: { availability: 'UNAVAILABLE', value: null },
        });
        expect(result.report.byCategory).toEqual([
          {
            categoryId: category.id,
            categoryName: category.name,
            amountJmd: '120.35',
          },
        ]);
        expect(result.report.byFarm).toEqual([
          { farmId: farm.id, farmName: farm.name, amountJmd: '100.25' },
        ]);
      } finally {
        await database.dispose();
      }
    }, 120_000);
  },
);
