import { Injectable } from '@nestjs/common';
import type {
  FlockPerformanceReport,
  FlockWithMetricsV2,
  InventoryPerformanceReport,
  ReportMetadata,
  SalesPerformanceReport,
} from '@ancastle/types';
import type {
  FlockApiQuery,
  SalesPerformanceReportQuery,
} from '@ancastle/validation';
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

function reportMetadata(input: SalesPerformanceReportQuery): ReportMetadata {
  const period =
    input.fromDate && input.toDate
      ? { fromDate: input.fromDate, toDate: input.toDate }
      : null;
  return {
    generatedAt: new Date().toISOString(),
    timeZone: 'America/Jamaica',
    dateMode: period
      ? 'PERIOD'
      : input.asOfDate
        ? 'AS_OF_DATE'
        : 'CURRENT_STATE',
    period,
    asOfDate: input.asOfDate ?? null,
    farmId: null,
    timeGrain: null,
    dimensions: ['CUSTOMER', 'PRODUCT'],
    consistentSnapshot: true,
  };
}

type SalesReportRow = {
  totalItems: bigint | number | null;
  [key: string]: unknown;
};

function pageMeta(input: SalesPerformanceReportQuery, total: number) {
  return {
    page: input.page,
    pageSize: input.pageSize,
    totalItems: total,
    totalPages: Math.ceil(total / input.pageSize),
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

  async salesPerformance(
    context: OrganizationContext,
    input: SalesPerformanceReportQuery,
  ): Promise<{ report: SalesPerformanceReport; metadata: ReportMetadata }> {
    const result = await this.prisma.$transaction(
      async (tx) => {
        const farms = await tx.farm.findMany({
          where: this.farms.farmWhere(context),
          select: { id: true },
        });
        const farmIds = farms.map((farm) => farm.id);
        const cutoff = input.asOfDate ?? input.toDate;
        const snapshotCutoff = cutoff
          ? Prisma.sql`AND e."createdAt" < ((${cutoff}::date + 1)::timestamp AT TIME ZONE 'America/Jamaica')`
          : Prisma.empty;
        const confirmationPeriod =
          input.fromDate && input.toDate
            ? Prisma.sql`AND EXISTS (
              SELECT 1 FROM "order_events" ce
              WHERE ce."organizationId" = o."organizationId"
                AND ce."orderId" = o.id AND ce.action = 'CONFIRMED'
                AND ce."createdAt" >= (${input.fromDate}::date::timestamp AT TIME ZONE 'America/Jamaica')
                AND ce."createdAt" < ((${input.toDate}::date + 1)::timestamp AT TIME ZONE 'America/Jamaica')
            )`
            : Prisma.empty;
        const cancellationPeriod =
          input.fromDate && input.toDate
            ? Prisma.sql`AND ce."createdAt" >= (${input.fromDate}::date::timestamp AT TIME ZONE 'America/Jamaica')
              AND ce."createdAt" < ((${input.toDate}::date + 1)::timestamp AT TIME ZONE 'America/Jamaica')`
            : input.asOfDate
              ? Prisma.sql`AND ce."createdAt" < ((${input.asOfDate}::date + 1)::timestamp AT TIME ZONE 'America/Jamaica')`
              : Prisma.empty;
        const fulfilmentDateFilter =
          input.fromDate && input.toDate
            ? Prisma.sql`AND fl."occurredAt" >= (${input.fromDate}::date::timestamp AT TIME ZONE 'America/Jamaica')
              AND fl."occurredAt" < ((${input.toDate}::date + 1)::timestamp AT TIME ZONE 'America/Jamaica')`
            : input.asOfDate
              ? Prisma.sql`AND fl."occurredAt" < ((${input.asOfDate}::date + 1)::timestamp AT TIME ZONE 'America/Jamaica')`
              : Prisma.empty;
        const farmFilter = farmIds.length
          ? Prisma.sql`AND fl."farmId" IN (${Prisma.join(farmIds.map((id) => Prisma.sql`${id}::uuid`))})`
          : Prisma.sql`AND FALSE`;
        const ctes = Prisma.sql`
          WITH latest_events AS (
            SELECT DISTINCT ON (e."orderId") e."organizationId", e."orderId", e.action,
              e."createdAt", e."commercialChanges"->'after' AS snapshot
            FROM "order_events" e
            WHERE e."organizationId" = ${context.organizationId}::uuid
              AND e."commercialChanges"->'after' IS NOT NULL
              ${snapshotCutoff}
            ORDER BY e."orderId", e."createdAt" DESC, e."orderVersion" DESC, e.id DESC
          ), order_snapshots AS (
            SELECT o.id, o."organizationId", o."customerId",
              e.snapshot AS snapshot,
              e.snapshot->'customer'->>'id' AS "snapshotCustomerId",
              e.snapshot->'customer'->>'code' AS "customerCode",
              e.snapshot->'customer'->>'name' AS "customerName",
              e.snapshot->>'commercialState' AS state,
              NULLIF(e.snapshot->>'totalAmount', '')::numeric AS "totalAmount",
              e.snapshot->'lines' AS lines
            FROM "orders" o JOIN latest_events e
              ON e."organizationId" = o."organizationId" AND e."orderId" = o.id
            WHERE o."organizationId" = ${context.organizationId}::uuid
          ), confirmed_orders AS (
            SELECT o.* FROM order_snapshots o
            WHERE o.state = 'CONFIRMED' ${confirmationPeriod}
          ), fulfilled_lines AS (
            SELECT fl."orderLineId", fl."orderId", os."snapshotCustomerId",
              os."customerCode", os."customerName", ol."productId", ol."productCode",
              ol."productName", ol.kind::text AS kind, ol.unit::text AS unit,
              COALESCE(SUM(CASE WHEN fl."reversesLineId" IS NULL THEN fl.quantity ELSE -fl.quantity END), 0) AS quantity,
              ol."unitPrice"
            FROM "fulfilment_lines" fl
            JOIN "orders" o ON o.id = fl."orderId" AND o."organizationId" = fl."organizationId"
            JOIN "order_lines" ol ON ol.id = fl."orderLineId" AND ol."organizationId" = fl."organizationId"
              AND ol."orderId" = fl."orderId"
            JOIN order_snapshots os ON os.id = o.id
            WHERE fl."organizationId" = ${context.organizationId}::uuid
              AND fl."farmId" IS NOT NULL ${farmFilter} ${fulfilmentDateFilter}
            GROUP BY fl."orderLineId", fl."orderId", os."snapshotCustomerId",
              os."customerCode", os."customerName", ol."productId", ol."productCode",
              ol."productName", ol.kind, ol.unit, ol."unitPrice"
          ), fulfilled_values AS (
            SELECT *, ROUND(quantity * "unitPrice", 2) AS value
            FROM fulfilled_lines WHERE quantity <> 0
          )
        `;

        const [summaryRows, customerRows, productRows] = await Promise.all([
          tx.$queryRaw<
            Array<{
              confirmedCount: string;
              cancelledCount: string;
              confirmedValue: string;
              fulfilledValue: string;
            }>
          >(Prisma.sql`
            ${ctes}
            SELECT
              (SELECT COUNT(*)::text FROM confirmed_orders) AS "confirmedCount",
              (SELECT COUNT(DISTINCT ce."orderId")::text FROM "order_events" ce
                WHERE ce."organizationId" = ${context.organizationId}::uuid
                  AND ce.action = 'CANCELLED' ${cancellationPeriod}) AS "cancelledCount",
              ROUND(COALESCE((SELECT SUM("totalAmount") FROM confirmed_orders), 0), 2)::text AS "confirmedValue",
              ROUND(COALESCE((SELECT SUM(value) FROM fulfilled_values), 0), 2)::text AS "fulfilledValue"
          `),
          tx.$queryRaw<SalesReportRow[]>(Prisma.sql`
            ${ctes}, confirmed_totals AS (
              SELECT (snapshot->'customer'->>'id') AS id,
                snapshot->'customer'->>'code' AS code, snapshot->'customer'->>'name' AS name,
                COUNT(*) AS order_count, SUM("totalAmount") AS value
              FROM confirmed_orders GROUP BY 1, 2, 3
            ), fulfilled AS (
              SELECT "snapshotCustomerId" AS id, "customerCode" AS code, "customerName" AS name,
                SUM(value) AS value
              FROM fulfilled_values GROUP BY 1, 2, 3
            ), combined AS (
              SELECT COALESCE(c.id, f.id) AS id, COALESCE(c.code, f.code) AS code,
                COALESCE(c.name, f.name) AS name, COALESCE(c.order_count, 0) AS order_count,
                COALESCE(c.value, 0) AS confirmed_value, COALESCE(f.value, 0) AS fulfilled_value
              FROM confirmed_totals c FULL OUTER JOIN fulfilled f ON f.id = c.id
            )
            SELECT id AS "customerId", code AS "customerCode", name AS "customerName",
              order_count::text AS "confirmedOrderCount",
              ROUND(confirmed_value, 2)::text AS "confirmedOrderValueJmd",
              ROUND(fulfilled_value, 2)::text AS "fulfilledValueJmd",
              COUNT(*) OVER() AS "totalItems"
            FROM combined ORDER BY confirmed_value DESC, fulfilled_value DESC, id
            LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}
          `),
          tx.$queryRaw<SalesReportRow[]>(Prisma.sql`
            ${ctes}, ordered AS (
              SELECT line->>'productId' AS id, line->>'productCode' AS code,
                line->>'productName' AS name, line->>'kind' AS kind, line->>'unit' AS unit,
                SUM((line->>'orderedQuantity')::numeric) AS quantity,
                SUM((line->>'lineAmount')::numeric) AS value
              FROM confirmed_orders o CROSS JOIN LATERAL jsonb_array_elements(o.lines) line
              WHERE line->>'isRemoved' <> 'true'
              GROUP BY 1, 2, 3, 4, 5
            ), fulfilled AS (
              SELECT "productId"::text AS id, "productCode" AS code, "productName" AS name,
                kind, unit, SUM(quantity) AS quantity, SUM(value) AS value
              FROM fulfilled_values GROUP BY 1, 2, 3, 4, 5
            ), combined AS (
              SELECT COALESCE(o.id, f.id) AS id, COALESCE(o.code, f.code) AS code,
                COALESCE(o.name, f.name) AS name, COALESCE(o.kind, f.kind) AS kind,
                COALESCE(o.unit, f.unit) AS unit, COALESCE(o.quantity, 0) AS ordered_quantity,
                COALESCE(f.quantity, 0) AS fulfilled_quantity, COALESCE(o.value, 0) AS ordered_value,
                COALESCE(f.value, 0) AS fulfilled_value
              FROM ordered o FULL OUTER JOIN fulfilled f ON f.id = o.id AND f.unit = o.unit
            )
            SELECT id AS "productId", code AS "productCode", name AS "productName", kind, unit,
              ordered_quantity::text AS "orderedQuantity", fulfilled_quantity::text AS "fulfilledQuantity",
              ROUND(ordered_value, 2)::text AS "confirmedOrderValueJmd",
              ROUND(fulfilled_value, 2)::text AS "fulfilledValueJmd",
              COUNT(*) OVER() AS "totalItems"
            FROM combined ORDER BY ordered_value DESC, fulfilled_value DESC, id
            LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}
          `),
        ]);
        const summary = summaryRows[0];
        const totalCustomers = Number(customerRows[0]?.totalItems ?? 0);
        const totalProducts = Number(productRows[0]?.totalItems ?? 0);
        return {
          summary: {
            confirmedOrderCount: summary.confirmedCount,
            cancelledOrderCount: summary.cancelledCount,
            confirmedOrderValueJmd: summary.confirmedValue,
            fulfilledValueJmd: summary.fulfilledValue,
          },
          fulfilmentFarmScope: 'ACCESSIBLE_FARMS',
          customers: customerRows.map(({ totalItems: _total, ...row }) => row),
          products: productRows.map(({ totalItems: _total, ...row }) => row),
          customerPagination: pageMeta(input, totalCustomers),
          productPagination: pageMeta(input, totalProducts),
        } as SalesPerformanceReport;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { report: result, metadata: reportMetadata(input) };
  }
}
