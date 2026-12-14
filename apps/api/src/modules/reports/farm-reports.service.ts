import { Injectable } from '@nestjs/common';
import type {
  FlockPerformanceReport,
  FlockWithMetricsV2,
  InventoryPerformanceReport,
  ReportMetadata,
} from '@ancastle/types';
import type { FlockApiQuery } from '@ancastle/validation';
import { PrismaService } from '../../database/prisma.service.js';
import { Prisma } from '../../generated/prisma/client.js';
import { FarmAccessService } from '../authorization/farm-access.service.js';
import type { OrganizationContext } from '../authorization/organization-context.js';
import { FlocksService } from '../poultry/flocks.service.js';

function jamaicaDate(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Jamaica',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function metadata(
  farmId: string,
  dimensions: ReportMetadata['dimensions'],
): ReportMetadata {
  return {
    generatedAt: new Date().toISOString(),
    timeZone: 'America/Jamaica',
    dateMode: 'CURRENT_STATE',
    period: null,
    asOfDate: null,
    farmId,
    timeGrain: null,
    dimensions,
    consistentSnapshot: true,
  };
}

@Injectable()
export class FarmReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly farms: FarmAccessService,
    private readonly flocks: FlocksService,
  ) {}

  async inventory(
    context: OrganizationContext,
    farmId: string,
    page: number,
    pageSize: number,
  ): Promise<{ report: InventoryPerformanceReport; metadata: ReportMetadata }> {
    await this.farms.resolve(context, farmId);
    const report = await this.prisma.$transaction(
      async (tx) => {
        const items = await tx.inventoryItem.findMany({
          where: { organizationId: context.organizationId },
          select: {
            id: true,
            code: true,
            name: true,
            unit: true,
            category: true,
            lowStockThreshold: true,
          },
          orderBy: [{ code: 'asc' }, { id: 'asc' }],
        });
        const [balances, recentIssues, movementTotals] = await Promise.all([
          tx.inventoryMovement.groupBy({
            by: ['inventoryItemId'],
            where: { organizationId: context.organizationId, farmId },
            _sum: { quantity: true },
            _count: { _all: true },
          }),
          tx.inventoryMovement.groupBy({
            by: ['inventoryItemId'],
            where: {
              organizationId: context.organizationId,
              farmId,
              reason: 'ISSUE',
              occurredAt: { gte: new Date(Date.now() - 30 * 86_400_000) },
            },
            _sum: { quantity: true },
          }),
          tx.inventoryMovement.groupBy({
            by: ['inventoryItemId', 'reason'],
            where: { organizationId: context.organizationId, farmId },
            _sum: { quantity: true },
          }),
        ]);
        const balanceByItem = new Map(
          balances.map((row) => [row.inventoryItemId, row]),
        );
        const usageByItem = new Map(
          recentIssues.map((row) => [row.inventoryItemId, row._sum.quantity]),
        );
        const movementsByItem = new Map<
          string,
          Record<'RECEIPT' | 'ISSUE' | 'ADJUSTMENT', Prisma.Decimal>
        >();
        for (const row of movementTotals) {
          const quantities = movementsByItem.get(row.inventoryItemId) ?? {
            RECEIPT: new Prisma.Decimal(0),
            ISSUE: new Prisma.Decimal(0),
            ADJUSTMENT: new Prisma.Decimal(0),
          };
          quantities[row.reason] = row._sum.quantity ?? new Prisma.Decimal(0);
          movementsByItem.set(row.inventoryItemId, quantities);
        }
        const rows = items.map((item) => {
          const balance = balanceByItem.get(item.id);
          const hasMovementHistory = (balance?._count._all ?? 0) > 0;
          const quantity = balance?._sum.quantity ?? new Prisma.Decimal(0);
          const movementQuantities = movementsByItem.get(item.id) ?? {
            RECEIPT: new Prisma.Decimal(0),
            ISSUE: new Prisma.Decimal(0),
            ADJUSTMENT: new Prisma.Decimal(0),
          };
          const stockStatus = !hasMovementHistory
            ? ('UNAVAILABLE' as const)
            : quantity.isZero()
              ? ('OUT_OF_STOCK' as const)
              : item.lowStockThreshold === null
                ? ('UNMONITORED' as const)
                : quantity.lessThanOrEqualTo(item.lowStockThreshold)
                  ? ('LOW' as const)
                  : ('HEALTHY' as const);
          return {
            item: {
              ...item,
              lowStockThreshold: item.lowStockThreshold?.toString() ?? null,
            },
            stockOnHand: hasMovementHistory ? quantity.toString() : null,
            stockAvailability: hasMovementHistory
              ? ('AVAILABLE' as const)
              : ('UNAVAILABLE' as const),
            stockReason: hasMovementHistory
              ? null
              : ('MISSING_SOURCE_DATA' as const),
            stockStatus,
            movementCount: balance?._count._all ?? 0,
            movementQuantities: {
              RECEIPT: movementQuantities.RECEIPT.toString(),
              ISSUE: movementQuantities.ISSUE.toString(),
              ADJUSTMENT: movementQuantities.ADJUSTMENT.toString(),
            },
            usageLast30Days: (usageByItem.get(item.id) ?? new Prisma.Decimal(0))
              .negated()
              .toString(),
          };
        });
        const summary = {
          itemCount: rows.length,
          lowStockItemCount: rows.filter((row) => row.stockStatus === 'LOW')
            .length,
          outOfStockItemCount: rows.filter(
            (row) => row.stockStatus === 'OUT_OF_STOCK',
          ).length,
          unmonitoredItemCount: rows.filter(
            (row) => row.stockStatus === 'UNMONITORED',
          ).length,
          unavailableStockItemCount: rows.filter(
            (row) => row.stockStatus === 'UNAVAILABLE',
          ).length,
        };
        return {
          rows: rows.slice((page - 1) * pageSize, page * pageSize),
          pagination: {
            page,
            pageSize,
            totalItems: rows.length,
            totalPages: Math.ceil(rows.length / pageSize),
          },
          summary,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
    return { report, metadata: metadata(farmId, ['INVENTORY_ITEM']) };
  }

  async flockPerformance(
    context: OrganizationContext,
    farmId: string,
    input: Omit<FlockApiQuery, 'ageAndMaturityAsOfDate'> & {
      ageAndMaturityAsOfDate?: string;
    },
  ): Promise<{ report: FlockPerformanceReport; metadata: ReportMetadata }> {
    const ageAndMaturityAsOfDate =
      input.ageAndMaturityAsOfDate ?? jamaicaDate();
    const result = await this.flocks.list(context, farmId, {
      ...input,
      ageAndMaturityAsOfDate,
    });
    const rows: FlockWithMetricsV2[] = result.data;
    return {
      report: {
        rows,
        pagination: result.meta,
      },
      metadata: metadata(farmId, ['FLOCK']),
    };
  }
}
