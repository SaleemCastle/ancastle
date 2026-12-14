import { randomUUID } from 'node:crypto';
import type { CreateOrderInput } from '@ancastle/validation';
import { temporaryDatabase } from '../../test/temporary-database.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { FarmAccessService } from '../authorization/farm-access.service.js';
import { OrganizationContext } from '../authorization/organization-context.js';
import { SalesOrdersService } from '../sales-orders/sales-orders.service.js';
import { FarmReportsService } from './farm-reports.service.js';

describe.skipIf(!process.env.DATABASE_URL)(
  'sales performance report (PostgreSQL)',
  () => {
    it('reads confirmed event snapshots and executes separate customer/product fulfilment aggregates', async () => {
      const database = await temporaryDatabase();
      try {
        const org = await database.prisma.organization.create({
          data: { name: 'Sales report', slug: `sales-report-${randomUUID()}` },
        });
        const user = await database.prisma.user.create({
          data: {
            email: `${randomUUID()}@example.com`,
            passwordHash: 'unused',
          },
        });
        const membership = await database.prisma.organizationMembership.create({
          data: { organizationId: org.id, userId: user.id, role: 'ADMIN' },
        });
        await database.prisma.farm.create({
          data: { organizationId: org.id, code: 'F-1', name: 'Report farm' },
        });
        const customer = await database.prisma.customer.create({
          data: {
            organizationId: org.id,
            code: 'CUS-1',
            name: 'Report customer',
            type: 'BUSINESS',
          },
        });
        const product = await database.prisma.salesProduct.create({
          data: {
            organizationId: org.id,
            code: 'PRD-1',
            name: 'Birds',
            kind: 'POULTRY',
            unit: 'EACH',
          },
        });
        const context = new OrganizationContext(
          org.id,
          membership.id,
          user.id,
          'ADMIN',
        );
        const orders = new SalesOrdersService(database.prisma);
        const orderInput = {
          customerId: customer.id,
          currency: 'JMD',
          terms: { saleType: 'CASH', creditTermDays: null },
          lines: [
            {
              productId: product.id,
              expectedProduct: { kind: 'POULTRY', unit: 'EACH' },
              quantity: '10',
              unitPrice: '12.3456',
            },
          ],
        } satisfies CreateOrderInput;
        const order = await orders.create(context, orderInput);
        await orders.confirm(context, order.id, { expectedOrderVersion: 1 });
        const cancelledOrder = await orders.create(context, orderInput);
        await orders.confirm(context, cancelledOrder.id, {
          expectedOrderVersion: 1,
        });
        await orders.cancel(context, cancelledOrder.id, {
          expectedOrderVersion: 2,
          reason: 'Cancelled report fixture',
        });

        const foreignOrg = await database.prisma.organization.create({
          data: {
            name: 'Foreign sales report',
            slug: `foreign-sales-report-${randomUUID()}`,
          },
        });
        const foreignMembership =
          await database.prisma.organizationMembership.create({
            data: {
              organizationId: foreignOrg.id,
              userId: user.id,
              role: 'ADMIN',
            },
          });
        const foreignCustomer = await database.prisma.customer.create({
          data: {
            organizationId: foreignOrg.id,
            code: 'CUS-FOREIGN',
            name: 'Foreign customer',
            type: 'BUSINESS',
          },
        });
        const foreignProduct = await database.prisma.salesProduct.create({
          data: {
            organizationId: foreignOrg.id,
            code: 'PRD-FOREIGN',
            name: 'Foreign birds',
            kind: 'POULTRY',
            unit: 'EACH',
          },
        });
        const foreignContext = new OrganizationContext(
          foreignOrg.id,
          foreignMembership.id,
          user.id,
          'ADMIN',
        );
        const foreignOrder = await orders.create(foreignContext, {
          ...orderInput,
          customerId: foreignCustomer.id,
          lines: [
            {
              ...orderInput.lines[0]!,
              productId: foreignProduct.id,
            },
          ],
        });
        await orders.confirm(foreignContext, foreignOrder.id, {
          expectedOrderVersion: 1,
        });

        const authorization = new AuthorizationService();
        const reports = new FarmReportsService(
          database.prisma,
          new FarmAccessService(database.prisma, authorization),
          {} as never,
        );
        const result = await reports.salesPerformance(context, {
          page: 1,
          pageSize: 20,
        });

        expect(result.report.summary).toEqual({
          confirmedOrderCount: '1',
          cancelledOrderCount: '1',
          confirmedOrderValueJmd: '123.46',
          fulfilledValueJmd: '0.00',
        });
        expect(result.report.customers).toMatchObject([
          {
            customerId: customer.id,
            confirmedOrderCount: '1',
            confirmedOrderValueJmd: '123.46',
            fulfilledValueJmd: '0.00',
          },
        ]);
        expect(result.report.products).toMatchObject([
          {
            productId: product.id,
            unit: 'EACH',
            orderedQuantity: '10',
            fulfilledQuantity: '0',
            confirmedOrderValueJmd: '123.46',
            fulfilledValueJmd: '0.00',
          },
        ]);
        expect(result.report.fulfilmentFarmScope).toBe('ACCESSIBLE_FARMS');
      } finally {
        await database.dispose();
      }
    }, 120_000);
  },
);
