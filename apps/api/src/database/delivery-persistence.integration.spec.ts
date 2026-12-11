import { randomUUID } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import { temporaryDatabase } from '../test/temporary-database.js';

describe('M8-03 delivery persistence migration (isolated PostgreSQL)', () => {
  async function fixture() {
    const database = await temporaryDatabase();
    const { prisma } = database;
    const organization = await prisma.organization.create({
      data: { name: 'Delivery fixture', slug: `delivery-${randomUUID()}` },
    });
    const farm = await prisma.farm.create({
      data: { organizationId: organization.id, code: 'NORTH', name: 'North' },
    });
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.com`,
        passwordHash: 'unused',
      },
    });
    const membership = await prisma.organizationMembership.create({
      data: { organizationId: organization.id, userId: user.id, role: 'OWNER' },
    });
    const customer = await prisma.customer.create({
      data: {
        organizationId: organization.id,
        code: 'CUS-1',
        name: 'Customer',
        type: 'BUSINESS',
      },
    });
    const item = await prisma.inventoryItem.create({
      data: {
        organizationId: organization.id,
        code: 'PRODUCE-1',
        name: 'Produce',
        category: 'PRODUCE',
        unit: 'KG',
      },
    });
    const product = await prisma.salesProduct.create({
      data: {
        organizationId: organization.id,
        code: 'PRODUCT-1',
        name: 'Produce',
        kind: 'PRODUCE',
        unit: 'KG',
        inventoryItemId: item.id,
      },
    });
    const order = await prisma.order.create({
      data: {
        organizationId: organization.id,
        customerId: customer.id,
        code: 'ORDER-1',
        actorUserId: user.id,
        customerCode: customer.code,
        customerName: customer.name,
        saleType: 'CASH',
      },
    });
    const orderLine = await prisma.orderLine.create({
      data: {
        organizationId: organization.id,
        orderId: order.id,
        lineNumber: 1,
        productId: product.id,
        productCode: product.code,
        productName: product.name,
        kind: 'PRODUCE',
        unit: 'KG',
        inventoryItemId: item.id,
        orderedQuantity: '10',
        unitPrice: '2',
      },
    });
    await prisma.order.update({
      where: { id: order.id },
      data: { commercialState: 'CONFIRMED', version: 2 },
    });
    return { database, organization, farm, user, membership, order, orderLine };
  }

  async function createRun(
    tx: Prisma.TransactionClient,
    input: {
      organizationId: string;
      farmId: string;
      userId: string;
      membershipId: string;
      commandKey?: string;
      scheduledDate?: Date;
    },
  ) {
    const scheduledDate =
      input.scheduledDate ?? new Date('2026-12-10T00:00:00.000Z');
    const commandKey = input.commandKey ?? randomUUID();
    const run = await tx.deliveryRun.create({
      data: {
        organizationId: input.organizationId,
        farmId: input.farmId,
        scheduledDate,
      },
    });
    await tx.deliveryEvent.create({
      data: {
        organizationId: input.organizationId,
        farmId: input.farmId,
        deliveryRunId: run.id,
        runVersion: 1,
        commandKey,
        action: 'CREATED',
        fromStatus: null,
        toStatus: 'PLANNED',
        actorUserId: input.userId,
        actorMembershipId: input.membershipId,
        reason: null,
        afterState: {
          status: 'PLANNED',
          scheduledDate: scheduledDate.toISOString().slice(0, 10),
          assignedDriverUserId: null,
          assignedVehicleId: null,
        },
      },
    });
    return { ...run, commandKey };
  }

  it('applies the full migration chain and installs tenant, history, and idempotency protections', async () => {
    const { database, organization, farm, user, membership } = await fixture();
    try {
      const tables = await database.prisma.$queryRaw<{ name: string | null }[]>`
        SELECT to_regclass('delivery_runs')::text AS name
        UNION ALL SELECT to_regclass('delivery_stops')::text
        UNION ALL SELECT to_regclass('delivery_stop_lines')::text
        UNION ALL SELECT to_regclass('delivery_fulfilment_references')::text
        UNION ALL SELECT to_regclass('delivery_events')::text
        UNION ALL SELECT to_regclass('delivery_command_receipts')::text
      `;
      expect(tables.map(({ name }) => name)).toEqual([
        'delivery_runs',
        'delivery_stops',
        'delivery_stop_lines',
        'delivery_fulfilment_references',
        'delivery_events',
        'delivery_command_receipts',
      ]);
      const acknowledgementColumns = await database.prisma.$queryRaw<
        { column_name: string }[]
      >`
        SELECT column_name FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'delivery_events'
          AND column_name IN ('recipientAcknowledgement', 'recipientAcknowledgedAt')
        ORDER BY column_name
      `;
      expect(
        acknowledgementColumns.map(({ column_name }) => column_name),
      ).toEqual(['recipientAcknowledgedAt', 'recipientAcknowledgement']);
      const acknowledgementConstraint = await database.prisma.$queryRaw<
        { convalidated: boolean }[]
      >`
        SELECT convalidated FROM pg_constraint
        WHERE conname = 'delivery_events_recipient_acknowledgement_integrity'
      `;
      expect(acknowledgementConstraint).toEqual([{ convalidated: false }]);

      const run = await database.prisma.$transaction(async (tx) => {
        const created = await createRun(tx, {
          organizationId: organization.id,
          farmId: farm.id,
          userId: user.id,
          membershipId: membership.id,
        });
        await tx.deliveryCommandReceipt.create({
          data: {
            organizationId: organization.id,
            farmId: farm.id,
            deliveryRunId: created.id,
            operation: 'CREATE_RUN',
            key: created.commandKey,
            requestHash: 'a'.repeat(64),
            hashVersion: 1,
            runVersion: 1,
            actorUserId: user.id,
            actorMembershipId: membership.id,
            responseStatus: 201,
          },
        });
        return created;
      });

      const event = await database.prisma.deliveryEvent.findFirstOrThrow({
        where: { organizationId: organization.id, deliveryRunId: run.id },
      });
      await expect(
        database.prisma.deliveryEvent.update({
          where: { id: event.id },
          data: { reason: 'rewrite' },
        }),
      ).rejects.toThrow();

      const otherOrganization = await database.prisma.organization.create({
        data: { name: 'Different tenant', slug: `foreign-${randomUUID()}` },
      });
      const foreignFarm = await database.prisma.farm.create({
        data: {
          organizationId: otherOrganization.id,
          code: 'FOREIGN',
          name: 'Foreign',
        },
      });
      await expect(
        database.prisma.$transaction(async (tx) => {
          await createRun(tx, {
            organizationId: organization.id,
            farmId: foreignFarm.id,
            userId: user.id,
            membershipId: membership.id,
          });
        }),
      ).rejects.toThrow();
    } finally {
      await database.dispose();
    }
  }, 120_000);

  it('uses exact order-line reservations and rejects invalid time or quantity writes', async () => {
    const { database, organization, farm, user, membership, order, orderLine } =
      await fixture();
    try {
      const first = await database.prisma.$transaction(async (tx) => {
        const run = await createRun(tx, {
          organizationId: organization.id,
          farmId: farm.id,
          userId: user.id,
          membershipId: membership.id,
        });
        const stop = await tx.deliveryStop.create({
          data: {
            organizationId: organization.id,
            farmId: farm.id,
            deliveryRunId: run.id,
            orderId: order.id,
            stopNumber: 1,
            method: 'DELIVERY',
            scheduledTime: '09:15',
            deliveryAddress: '1 Farm Road',
            deliveryInstructions: null,
          },
        });
        const line = await tx.deliveryStopLine.create({
          data: {
            organizationId: organization.id,
            farmId: farm.id,
            deliveryRunId: run.id,
            deliveryStopId: stop.id,
            orderId: order.id,
            orderLineId: orderLine.id,
            plannedQuantity: '6.125',
            deliveredQuantity: '0',
            unit: 'KG',
          },
        });
        return { run, stop, line };
      });

      await expect(
        database.prisma.$transaction(async (tx) => {
          const run = await createRun(tx, {
            organizationId: organization.id,
            farmId: farm.id,
            userId: user.id,
            membershipId: membership.id,
          });
          const stop = await tx.deliveryStop.create({
            data: {
              organizationId: organization.id,
              farmId: farm.id,
              deliveryRunId: run.id,
              orderId: order.id,
              stopNumber: 1,
              method: 'PICKUP',
              scheduledTime: '10:00',
              deliveryAddress: null,
              deliveryInstructions: null,
            },
          });
          await tx.deliveryStopLine.create({
            data: {
              organizationId: organization.id,
              farmId: farm.id,
              deliveryRunId: run.id,
              deliveryStopId: stop.id,
              orderId: order.id,
              orderLineId: orderLine.id,
              plannedQuantity: '3.876',
              deliveredQuantity: '0',
              unit: 'KG',
            },
          });
        }),
      ).rejects.toThrow(/remaining order demand|reservation/i);

      await expect(
        database.prisma.deliveryStop.update({
          where: { id: first.stop.id },
          data: { scheduledTime: '25:00' },
        }),
      ).rejects.toThrow();
      await expect(
        database.prisma.deliveryStopLine.update({
          where: { id: first.line.id },
          data: { deliveredQuantity: '6.126' },
        }),
      ).rejects.toThrow();
    } finally {
      await database.dispose();
    }
  }, 120_000);
});
