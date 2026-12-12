import { Injectable } from '@nestjs/common';
import type { InventoryUnit } from '@ancastle/types';

import { BusinessException } from '../../common/exceptions/business.exception.js';
import { PrismaService } from '../../database/prisma.service.js';
import { lockMutation } from '../../database/mutation-locks.js';
import {
  NotificationEventType,
  NotificationSeverity,
  NotificationSourceType,
  Prisma,
} from '../../generated/prisma/client.js';
import type { OrganizationContext } from '../authorization/organization-context.js';

export interface FarmStockItem {
  inventoryItemId: string;
  stockOnHand: Prisma.Decimal;
}

export interface PostInventoryMovementInput {
  farmId: string;
  inventoryItemId: string;
  expectedInventoryUnit: InventoryUnit;
  quantity: Prisma.Decimal;
  reason: 'RECEIPT' | 'ISSUE' | 'ADJUSTMENT';
  occurredAt: Date;
  note?: string;
  reference?: string;
}

@Injectable()
export class InventoryStockService {
  constructor(private readonly prisma: PrismaService) {}

  async getStockOnHand(
    context: OrganizationContext,
    farmId: string,
    inventoryItemId: string,
  ): Promise<Prisma.Decimal> {
    await this.verifyOwnership(
      this.prisma,
      context.organizationId,
      farmId,
      inventoryItemId,
    );

    const result = await this.prisma.inventoryMovement.aggregate({
      where: {
        organizationId: context.organizationId,
        farmId,
        inventoryItemId,
      },
      _sum: {
        quantity: true,
      },
    });

    return result._sum.quantity ?? new Prisma.Decimal(0);
  }

  async listFarmStock(
    context: OrganizationContext,
    farmId: string,
  ): Promise<FarmStockItem[]> {
    await this.verifyFarm(this.prisma, context.organizationId, farmId);

    const items = await this.prisma.inventoryItem.findMany({
      where: {
        organizationId: context.organizationId,
      },
      select: {
        id: true,
      },
      orderBy: {
        code: 'asc',
      },
    });

    if (items.length === 0) {
      return [];
    }

    const balances = await this.prisma.inventoryMovement.groupBy({
      by: ['inventoryItemId'],
      where: {
        organizationId: context.organizationId,
        farmId,
      },
      _sum: {
        quantity: true,
      },
    });

    const balanceByItem = new Map(
      balances.map((balance) => [
        balance.inventoryItemId,
        balance._sum.quantity ?? new Prisma.Decimal(0),
      ]),
    );

    return items.map((item) => ({
      inventoryItemId: item.id,
      stockOnHand: balanceByItem.get(item.id) ?? new Prisma.Decimal(0),
    }));
  }

  async postMovement(
    context: OrganizationContext,
    input: PostInventoryMovementInput,
  ) {
    return this.prisma.$transaction(
      (tx) => this.postMovementInTransaction(tx, context, input),
      { isolationLevel: 'ReadCommitted' },
    );
  }

  /** Internal domain composition: caller owns commit/rollback and must propagate
   * failures. The stock-position lock is held until that transaction ends.
   * Use READ COMMITTED, as the ordinary postMovement entry point does.
   */
  async postMovementInTransaction(
    tx: Prisma.TransactionClient,
    context: OrganizationContext,
    input: PostInventoryMovementInput,
  ) {
    if (input.quantity.isZero()) {
      throw new BusinessException(
        'INVENTORY_MOVEMENT_ZERO_QUANTITY',
        'Inventory movement quantity must not be zero',
      );
    }

    await lockMutation(tx, context, {
      definitions: { inventory_items: [{ id: input.inventoryItemId }] },
      stock: [{ farmId: input.farmId, inventoryItemId: input.inventoryItemId }],
    });
    await this.verifyOwnership(
      tx,
      context.organizationId,
      input.farmId,
      input.inventoryItemId,
    );

    const item = await tx.inventoryItem.findFirstOrThrow({
      where: {
        organizationId: context.organizationId,
        id: input.inventoryItemId,
      },
      select: { unit: true, lowStockThreshold: true },
    });
    if (item.unit !== input.expectedInventoryUnit) {
      throw new BusinessException(
        'INVENTORY_DEFINITION_CHANGED',
        'Inventory unit changed; reload and review before posting',
        409,
      );
    }

    const balance = await tx.inventoryMovement.aggregate({
      where: {
        organizationId: context.organizationId,
        farmId: input.farmId,
        inventoryItemId: input.inventoryItemId,
      },
      _sum: {
        quantity: true,
      },
    });

    const currentStock = balance._sum.quantity ?? new Prisma.Decimal(0);

    const resultingStock = currentStock.add(input.quantity);

    if (resultingStock.isNegative()) {
      throw new BusinessException(
        'INSUFFICIENT_INVENTORY_STOCK',
        'Inventory movement would result in negative stock',
      );
    }

    const movement = await tx.inventoryMovement.create({
      data: {
        organizationId: context.organizationId,
        farmId: input.farmId,
        inventoryItemId: input.inventoryItemId,
        actorUserId: context.userId,
        quantity: input.quantity,
        reason: input.reason,
        occurredAt: input.occurredAt,
        note: input.note,
        reference: input.reference,
      },
    });

    const threshold = item.lowStockThreshold;
    const isLow =
      threshold !== null && resultingStock.lessThanOrEqualTo(threshold);
    const previousAlert = await tx.inventoryAlertState.findUnique({
      where: {
        organizationId_farmId_inventoryItemId: {
          organizationId: context.organizationId,
          farmId: input.farmId,
          inventoryItemId: input.inventoryItemId,
        },
      },
      select: { isLow: true },
    });

    await tx.inventoryAlertState.upsert({
      where: {
        organizationId_farmId_inventoryItemId: {
          organizationId: context.organizationId,
          farmId: input.farmId,
          inventoryItemId: input.inventoryItemId,
        },
      },
      create: {
        organizationId: context.organizationId,
        farmId: input.farmId,
        inventoryItemId: input.inventoryItemId,
        isLow,
        lastMovementId: movement.id,
      },
      update: { isLow, lastMovementId: movement.id },
    });

    if (isLow && previousAlert?.isLow !== true) {
      await tx.notificationOutboxEvent.create({
        data: {
          organizationId: context.organizationId,
          farmId: input.farmId,
          eventType: NotificationEventType.INVENTORY_LOW_STOCK,
          severity: NotificationSeverity.ACTION_REQUIRED,
          sourceType: NotificationSourceType.INVENTORY_MOVEMENT,
          sourceId: movement.id,
          deduplicationKey: `inventory-low:${input.farmId}:${input.inventoryItemId}:${movement.id}`,
          occurredAt: input.occurredAt,
        },
      });
    }

    return movement;
  }

  private async verifyOwnership(
    prisma: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    farmId: string,
    inventoryItemId: string,
  ): Promise<void> {
    const [farm, item] = await Promise.all([
      prisma.farm.findFirst({
        where: {
          id: farmId,
          organizationId,
        },
        select: {
          id: true,
        },
      }),
      prisma.inventoryItem.findFirst({
        where: {
          id: inventoryItemId,
          organizationId,
        },
        select: {
          id: true,
        },
      }),
    ]);

    if (!farm || !item) {
      throw new BusinessException(
        'INVENTORY_SCOPE_NOT_FOUND',
        'Inventory item or farm was not found',
      );
    }
  }

  private async verifyFarm(
    prisma: Prisma.TransactionClient | PrismaService,
    organizationId: string,
    farmId: string,
  ): Promise<void> {
    const farm = await prisma.farm.findFirst({
      where: {
        id: farmId,
        organizationId,
      },
      select: {
        id: true,
      },
    });

    if (!farm) {
      throw new BusinessException('FARM_NOT_FOUND', 'Farm was not found');
    }
  }
}
