import { Injectable } from '@nestjs/common';
import type {
  FinancePerformanceReport,
  ExpensePerformanceReport,
  DeliveryPerformanceReport,
  FlockPerformanceReport,
  FlockWithMetricsV2,
  InventoryPerformanceReport,
  ReportMetadata,
  ReportMetric,
  SalesPerformanceReport,
} from '@ancastle/types';
import type {
  FinancePerformanceReportQuery,
  DeliveryPerformanceReportQuery,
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

function financeReportMetadata(
  input: FinancePerformanceReportQuery,
): ReportMetadata {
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
    dimensions: ['CUSTOMER', 'AGING_BUCKET'],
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

  async deliveryPerformance(
    context: OrganizationContext,
    farmId: string,
    input: DeliveryPerformanceReportQuery,
  ): Promise<{ report: DeliveryPerformanceReport; metadata: ReportMetadata }> {
    await this.farms.resolve(context, farmId);
    const runDateFilter = input.fromDate
      ? Prisma.sql`AND r."scheduledDate" >= ${input.fromDate}::date AND r."scheduledDate" <= ${input.toDate}::date`
      : input.asOfDate
        ? Prisma.sql`AND r."scheduledDate" <= ${input.asOfDate}::date`
        : Prisma.empty;
    const expenseDateFilter = input.fromDate
      ? Prisma.sql`AND e."occurredOn" >= ${input.fromDate}::date AND e."occurredOn" <= ${input.toDate}::date`
      : input.asOfDate
        ? Prisma.sql`AND e."occurredOn" <= ${input.asOfDate}::date`
        : Prisma.empty;
    const result = await this.prisma.$transaction(
      async (tx) => {
        const [summary] = await tx.$queryRaw<Array<Record<string, string>>>`
          WITH scoped_runs AS (
            SELECT r.id, r."scheduledDate", r.status
            FROM "delivery_runs" r
            WHERE r."organizationId" = ${context.organizationId}::uuid
              AND r."farmId" = ${farmId}::uuid ${runDateFilter}
          ), scoped_stops AS (
            SELECT s.id, s."deliveryRunId", s.status, r."scheduledDate", s."scheduledTime"
            FROM "delivery_stops" s
            JOIN scoped_runs r ON r.id = s."deliveryRunId"
            WHERE s."organizationId" = ${context.organizationId}::uuid
              AND s."farmId" = ${farmId}::uuid
          )
          SELECT
            (SELECT COUNT(*) FROM scoped_runs)::text AS "runCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status = 'PLANNED'::"DeliveryStatus")::text AS "plannedRunCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status = 'READY'::"DeliveryStatus")::text AS "readyRunCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status = 'IN_TRANSIT'::"DeliveryStatus")::text AS "inTransitRunCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status = 'COMPLETED'::"DeliveryStatus")::text AS "completedRunCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status = 'PARTIALLY_COMPLETED'::"DeliveryStatus")::text AS "partiallyCompletedRunCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status = 'FAILED'::"DeliveryStatus")::text AS "failedRunCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status = 'CANCELLED'::"DeliveryStatus")::text AS "cancelledRunCount",
            (SELECT COUNT(*) FROM scoped_runs WHERE status IN ('COMPLETED'::"DeliveryStatus", 'PARTIALLY_COMPLETED'::"DeliveryStatus", 'FAILED'::"DeliveryStatus", 'CANCELLED'::"DeliveryStatus"))::text AS "terminalRunCount",
            (SELECT COUNT(*) FROM scoped_stops)::text AS "stopCount",
            (SELECT COUNT(*) FROM scoped_stops WHERE status = 'COMPLETED'::"DeliveryStatus")::text AS "completedStopCount",
            (SELECT COUNT(*) FROM scoped_stops WHERE status = 'PARTIALLY_COMPLETED'::"DeliveryStatus")::text AS "partiallyCompletedStopCount",
            (SELECT COUNT(*) FROM scoped_stops WHERE status = 'FAILED'::"DeliveryStatus")::text AS "failedStopCount",
            (SELECT COUNT(*) FROM scoped_stops s WHERE s.status = 'COMPLETED'::"DeliveryStatus" AND EXISTS (
              SELECT 1 FROM "delivery_events" e
              WHERE e."organizationId" = ${context.organizationId}::uuid
                AND e."farmId" = ${farmId}::uuid AND e."deliveryRunId" = s."deliveryRunId"
                AND e."deliveryStopId" = s.id AND e.action = 'COMPLETE'::"DeliveryEventAction"
            ))::text AS "onTimeEligibleStopCount",
            (SELECT COUNT(*) FROM scoped_stops s WHERE s.status = 'COMPLETED'::"DeliveryStatus" AND EXISTS (
              SELECT 1 FROM "delivery_events" e
              WHERE e."organizationId" = ${context.organizationId}::uuid
                AND e."farmId" = ${farmId}::uuid
                AND e."deliveryRunId" = s."deliveryRunId"
                AND e."deliveryStopId" = s.id
                AND e.action = 'COMPLETE'::"DeliveryEventAction"
                AND e."createdAt" <= ((s."scheduledDate"::text || ' ' || s."scheduledTime")::timestamp AT TIME ZONE 'America/Jamaica')
            ))::text AS "onTimeCompletedStopCount"
        `;
        const [byScheduledDate, costSummary, costsByOccurredDate, costsByRun] =
          await Promise.all([
            tx.$queryRaw<
              Array<{
                scheduledDate: string;
                runCount: string;
                completedRunCount: string;
                partiallyCompletedRunCount: string;
                failedRunCount: string;
                stopCount: string;
                completedStopCount: string;
                partiallyCompletedStopCount: string;
                failedStopCount: string;
              }>
            >`
              WITH scoped_runs AS (
                SELECT r.id, r."scheduledDate", r.status FROM "delivery_runs" r
                WHERE r."organizationId" = ${context.organizationId}::uuid
                  AND r."farmId" = ${farmId}::uuid ${runDateFilter}
              ), run_counts AS (
                SELECT "scheduledDate",
                  COUNT(*) AS "runCount",
                  COUNT(*) FILTER (WHERE status = 'COMPLETED'::"DeliveryStatus") AS "completedRunCount",
                  COUNT(*) FILTER (WHERE status = 'PARTIALLY_COMPLETED'::"DeliveryStatus") AS "partiallyCompletedRunCount",
                  COUNT(*) FILTER (WHERE status = 'FAILED'::"DeliveryStatus") AS "failedRunCount"
                FROM scoped_runs GROUP BY "scheduledDate"
              ), stop_counts AS (
                SELECT r."scheduledDate", COUNT(s.id) AS "stopCount",
                  COUNT(s.id) FILTER (WHERE s.status = 'COMPLETED'::"DeliveryStatus") AS "completedStopCount",
                  COUNT(s.id) FILTER (WHERE s.status = 'PARTIALLY_COMPLETED'::"DeliveryStatus") AS "partiallyCompletedStopCount",
                  COUNT(s.id) FILTER (WHERE s.status = 'FAILED'::"DeliveryStatus") AS "failedStopCount"
                FROM scoped_runs r LEFT JOIN "delivery_stops" s
                  ON s."organizationId" = ${context.organizationId}::uuid AND s."farmId" = ${farmId}::uuid AND s."deliveryRunId" = r.id
                GROUP BY r."scheduledDate"
              )
              SELECT to_char(r."scheduledDate", 'YYYY-MM-DD') AS "scheduledDate",
                r."runCount"::text, r."completedRunCount"::text, r."partiallyCompletedRunCount"::text,
                r."failedRunCount"::text, s."stopCount"::text, s."completedStopCount"::text,
                s."partiallyCompletedStopCount"::text, s."failedStopCount"::text
              FROM run_counts r JOIN stop_counts s USING ("scheduledDate")
              ORDER BY r."scheduledDate" ASC
            `,
            tx.$queryRaw<Array<{ amountJmd: string }>>`
              SELECT ROUND(COALESCE(SUM(e.amount), 0), 2)::text AS "amountJmd"
              FROM "delivery_run_expense_links" l
              JOIN "expenses" e ON e.id = l."expenseId" AND e."organizationId" = l."organizationId" AND e."farmId" = l."farmId"
              WHERE l."organizationId" = ${context.organizationId}::uuid AND l."farmId" = ${farmId}::uuid
                AND e.status = 'POSTED'::"ExpenseStatus" AND e.attribution = 'FARM'::"ExpenseAttribution" ${expenseDateFilter}
            `,
            tx.$queryRaw<Array<{ occurredOn: string; amountJmd: string }>>`
              SELECT to_char(e."occurredOn", 'YYYY-MM-DD') AS "occurredOn", ROUND(SUM(e.amount), 2)::text AS "amountJmd"
              FROM "delivery_run_expense_links" l
              JOIN "expenses" e ON e.id = l."expenseId" AND e."organizationId" = l."organizationId" AND e."farmId" = l."farmId"
              WHERE l."organizationId" = ${context.organizationId}::uuid AND l."farmId" = ${farmId}::uuid
                AND e.status = 'POSTED'::"ExpenseStatus" AND e.attribution = 'FARM'::"ExpenseAttribution" ${expenseDateFilter}
              GROUP BY e."occurredOn" ORDER BY e."occurredOn" ASC
            `,
            tx.$queryRaw<
              Array<{
                deliveryRunId: string;
                scheduledDate: string;
                amountJmd: string;
              }>
            >`
              SELECT r.id AS "deliveryRunId", to_char(r."scheduledDate", 'YYYY-MM-DD') AS "scheduledDate", ROUND(SUM(e.amount), 2)::text AS "amountJmd"
              FROM "delivery_run_expense_links" l
              JOIN "delivery_runs" r ON r.id = l."deliveryRunId" AND r."organizationId" = l."organizationId" AND r."farmId" = l."farmId"
              JOIN "expenses" e ON e.id = l."expenseId" AND e."organizationId" = l."organizationId" AND e."farmId" = l."farmId"
              WHERE l."organizationId" = ${context.organizationId}::uuid AND l."farmId" = ${farmId}::uuid
                AND e.status = 'POSTED'::"ExpenseStatus" AND e.attribution = 'FARM'::"ExpenseAttribution" ${expenseDateFilter}
              GROUP BY r.id, r."scheduledDate" ORDER BY r."scheduledDate", r.id
            `,
          ]);
        return {
          summary: summary!,
          byScheduledDate,
          costSummary: costSummary![0]!,
          costsByOccurredDate,
          costsByRun,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
    const completed = BigInt(result.summary.onTimeEligibleStopCount!);
    const onTime = BigInt(result.summary.onTimeCompletedStopCount!);
    const rateMetric: ReportMetric =
      completed === 0n
        ? {
            key: 'on_time_completion_rate',
            label: 'On-time completion rate',
            unit: 'PERCENTAGE_POINTS',
            currency: null,
            quantityUnit: null,
            dateBasis: 'BUSINESS_DATE',
            availability: 'UNAVAILABLE',
            value: null,
            reason: 'MISSING_SOURCE_DATA',
          }
        : {
            key: 'on_time_completion_rate',
            label: 'On-time completion rate',
            unit: 'PERCENTAGE_POINTS',
            currency: null,
            quantityUnit: null,
            dateBasis: 'BUSINESS_DATE',
            availability: 'AVAILABLE',
            value: this.percentagePoints(onTime, completed),
            reason: null,
          };
    return {
      report: {
        farmScope: 'AUTHORIZED_FARM',
        currency: 'JMD',
        integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING',
        summary: {
          runCount: result.summary.runCount!,
          plannedRunCount: result.summary.plannedRunCount!,
          readyRunCount: result.summary.readyRunCount!,
          inTransitRunCount: result.summary.inTransitRunCount!,
          completedRunCount: result.summary.completedRunCount!,
          partiallyCompletedRunCount:
            result.summary.partiallyCompletedRunCount!,
          failedRunCount: result.summary.failedRunCount!,
          cancelledRunCount: result.summary.cancelledRunCount!,
          terminalRunCount: result.summary.terminalRunCount!,
          stopCount: result.summary.stopCount!,
          completedStopCount: result.summary.completedStopCount!,
          partiallyCompletedStopCount:
            result.summary.partiallyCompletedStopCount!,
          failedStopCount: result.summary.failedStopCount!,
          onTimeEligibleStopCount: result.summary.onTimeEligibleStopCount!,
          onTimeCompletionRate: rateMetric,
          attributedPostedRunCostsJmd: result.costSummary.amountJmd,
        },
        byScheduledDate: result.byScheduledDate,
        costsByOccurredDate: result.costsByOccurredDate,
        costsByRun: result.costsByRun,
      },
      metadata: {
        generatedAt: new Date().toISOString(),
        timeZone: 'America/Jamaica',
        dateMode: input.fromDate
          ? 'PERIOD'
          : input.asOfDate
            ? 'AS_OF_DATE'
            : 'CURRENT_STATE',
        period: input.fromDate
          ? { fromDate: input.fromDate, toDate: input.toDate! }
          : null,
        asOfDate: input.asOfDate ?? null,
        farmId,
        timeGrain: null,
        dimensions: ['DELIVERY_OUTCOME', 'FARM'],
        consistentSnapshot: true,
      },
    };
  }

  private percentagePoints(numerator: bigint, denominator: bigint): string {
    const scaled = (numerator * 10_000n + denominator / 2n) / denominator;
    return `${scaled / 100n}.${String(scaled % 100n).padStart(2, '0')}`;
  }

  async expensePerformance(
    context: OrganizationContext,
    input: FinancePerformanceReportQuery,
  ): Promise<{ report: ExpensePerformanceReport; metadata: ReportMetadata }> {
    const expenseDateFilter = input.fromDate
      ? Prisma.sql`AND e."occurredOn" >= ${input.fromDate}::date AND e."occurredOn" <= ${input.toDate}::date`
      : input.asOfDate
        ? Prisma.sql`AND e."occurredOn" <= ${input.asOfDate}::date`
        : Prisma.empty;
    const paymentDateFilter = input.fromDate
      ? Prisma.sql`AND (pe."paymentDate" IS NULL OR (pe."paymentDate" >= ${input.fromDate}::date AND pe."paymentDate" <= ${input.toDate}::date))`
      : input.asOfDate
        ? Prisma.sql`AND (pe."paymentDate" IS NULL OR pe."paymentDate" <= ${input.asOfDate}::date)`
        : Prisma.empty;
    const result = await this.prisma.$transaction(
      async (tx) => {
        const [summary] = await tx.$queryRaw<
          Array<{
            postedExpenseCount: string;
            recognizedCostJmd: string;
            farmAttributedCostJmd: string;
            sharedUnallocatedCostJmd: string;
            recordedCashPaymentsJmd: string;
            undatedCashPaymentsJmd: string;
          }>
        >`
          WITH posted AS (
            SELECT e.id, e."categoryId", e."farmId", e.attribution, e.amount, e."occurredOn"
            FROM "expenses" e
            WHERE e."organizationId" = ${context.organizationId}::uuid
              AND e.status = 'POSTED'::"ExpenseStatus"
          ), period_expenses AS (
            SELECT e.* FROM posted e WHERE TRUE ${expenseDateFilter}
          ), active_payments AS (
            SELECT pe.id, pe.amount, pe."paymentDate"
            FROM "expense_payment_events" pe
            JOIN posted e ON e.id = pe."expenseId"
            WHERE pe."organizationId" = ${context.organizationId}::uuid
              AND pe.type = 'RECORDED'::"ExpensePaymentEventType"
              AND NOT EXISTS (
                SELECT 1 FROM "expense_payment_events" reversal
                WHERE reversal."organizationId" = pe."organizationId"
                  AND reversal."expenseId" = pe."expenseId"
                  AND reversal."reversesEventId" = pe.id
                  AND reversal.type = 'REVERSED'::"ExpensePaymentEventType"
              )
              ${paymentDateFilter}
          )
          SELECT
            (SELECT COUNT(*)::text FROM period_expenses) AS "postedExpenseCount",
            ROUND(COALESCE((SELECT SUM(amount) FROM period_expenses), 0), 2)::text AS "recognizedCostJmd",
            ROUND(COALESCE((SELECT SUM(amount) FROM period_expenses WHERE attribution = 'FARM'::"ExpenseAttribution"), 0), 2)::text AS "farmAttributedCostJmd",
            ROUND(COALESCE((SELECT SUM(amount) FROM period_expenses WHERE attribution = 'SHARED_UNALLOCATED'::"ExpenseAttribution"), 0), 2)::text AS "sharedUnallocatedCostJmd",
            ROUND(COALESCE((SELECT SUM(amount) FROM active_payments WHERE "paymentDate" IS NOT NULL), 0), 2)::text AS "recordedCashPaymentsJmd",
            ROUND(COALESCE((SELECT SUM(amount) FROM active_payments WHERE "paymentDate" IS NULL), 0), 2)::text AS "undatedCashPaymentsJmd"
        `;
        const [byCategory, byFarm] = await Promise.all([
          tx.$queryRaw<
            Array<{
              categoryId: string;
              categoryName: string;
              amountJmd: string;
            }>
          >`
            SELECT c.id AS "categoryId", c.name AS "categoryName", SUM(e.amount)::numeric(38,2)::text AS "amountJmd"
            FROM "expenses" e
            JOIN "expense_categories" c ON c.id = e."categoryId" AND c."organizationId" = e."organizationId"
            WHERE e."organizationId" = ${context.organizationId}::uuid
              AND e.status = 'POSTED'::"ExpenseStatus" ${expenseDateFilter}
            GROUP BY c.id, c.name ORDER BY SUM(e.amount) DESC, c.name, c.id
          `,
          tx.$queryRaw<
            Array<{ farmId: string; farmName: string; amountJmd: string }>
          >`
            SELECT f.id AS "farmId", f.name AS "farmName", SUM(e.amount)::numeric(38,2)::text AS "amountJmd"
            FROM "expenses" e
            JOIN "farms" f ON f.id = e."farmId" AND f."organizationId" = e."organizationId"
            WHERE e."organizationId" = ${context.organizationId}::uuid
              AND e.status = 'POSTED'::"ExpenseStatus"
              AND e.attribution = 'FARM'::"ExpenseAttribution" ${expenseDateFilter}
            GROUP BY f.id, f.name ORDER BY SUM(e.amount) DESC, f.name, f.id
          `,
        ]);
        return { summary: summary!, byCategory, byFarm };
      },
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      report: {
        currency: 'JMD',
        costRecognition: 'POSTED_EXPENSE_OCCURRENCE_DATE',
        paymentBasis: 'RECORDED_EXPENSE_PAYMENT_EVENTS',
        integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING',
        summary: {
          ...result.summary,
          flockAttributedCost: {
            key: 'flock_attributed_cost',
            label: 'Flock-attributed cost',
            unit: 'JMD',
            currency: 'JMD',
            quantityUnit: null,
            dateBasis: 'BUSINESS_DATE',
            availability: 'UNAVAILABLE',
            value: null,
            reason: 'BASIS_NOT_APPROVED',
          },
          profitability: {
            key: 'profitability',
            label: 'Profitability',
            unit: 'JMD',
            currency: 'JMD',
            quantityUnit: null,
            dateBasis: 'BUSINESS_DATE',
            availability: 'UNAVAILABLE',
            value: null,
            reason: 'BASIS_NOT_APPROVED',
          },
        },
        byCategory: result.byCategory,
        byFarm: result.byFarm,
      },
      metadata: {
        ...financeReportMetadata(input),
        dimensions: ['CATEGORY', 'FARM', 'ATTRIBUTION'],
      },
    };
  }

  async financePerformance(
    context: OrganizationContext,
    input: FinancePerformanceReportQuery,
  ): Promise<{ report: FinancePerformanceReport; metadata: ReportMetadata }> {
    const cutoffDate = input.asOfDate ?? input.toDate ?? jamaicaDate();
    const cutoff = Prisma.sql`((${cutoffDate}::date + 1)::timestamp AT TIME ZONE 'America/Jamaica')`;
    const periodStart = input.fromDate
      ? Prisma.sql`(${input.fromDate}::date::timestamp AT TIME ZONE 'America/Jamaica')`
      : Prisma.empty;
    const invoicePeriod = input.fromDate
      ? Prisma.sql`AND i."issuedAt" >= ${periodStart}`
      : Prisma.empty;
    const eventPeriod = input.fromDate
      ? Prisma.sql`AND e."createdAt" >= ${periodStart}`
      : Prisma.empty;
    const ctes = Prisma.sql`
      WITH issued_in_flow AS (
        SELECT i.id, i."customerId", i."grossAmount"
        FROM "invoices" i
        WHERE i."organizationId" = ${context.organizationId}::uuid
          AND i.status = 'ISSUED'
          AND i."currency" = 'JMD'
          AND i."issuedAt" < ${cutoff}
          ${invoicePeriod}
      ), verified_in_flow AS (
        SELECT p.id, p."customerId", p.amount, e."createdAt"
        FROM "payments" p
        JOIN "payment_lifecycle_events" e
          ON e."organizationId" = p."organizationId" AND e."paymentId" = p.id
          AND e.type = 'VERIFIED'
        WHERE p."organizationId" = ${context.organizationId}::uuid
          AND p.currency = 'JMD'
          AND e."createdAt" < ${cutoff}
          ${eventPeriod}
      ), reversed_in_flow AS (
        SELECT p.id, p."customerId", p.amount, e."createdAt"
        FROM "payments" p
        JOIN "payment_lifecycle_events" e
          ON e."organizationId" = p."organizationId" AND e."paymentId" = p.id
          AND e.type = 'REVERSED'
        JOIN "payment_lifecycle_events" verified
          ON verified."organizationId" = p."organizationId"
          AND verified."paymentId" = p.id AND verified.type = 'VERIFIED'
          AND verified."createdAt" <= e."createdAt"
        WHERE p."organizationId" = ${context.organizationId}::uuid
          AND p.currency = 'JMD'
          AND e."createdAt" < ${cutoff}
          ${eventPeriod}
      ), verified_as_of AS (
        SELECT p.id, p."customerId", p.amount
        FROM "payments" p
        JOIN "payment_lifecycle_events" verified
          ON verified."organizationId" = p."organizationId"
          AND verified."paymentId" = p.id AND verified.type = 'VERIFIED'
          AND verified."createdAt" < ${cutoff}
        WHERE p."organizationId" = ${context.organizationId}::uuid
          AND p.currency = 'JMD'
          AND NOT EXISTS (
            SELECT 1 FROM "payment_lifecycle_events" reversed
            WHERE reversed."organizationId" = p."organizationId"
              AND reversed."paymentId" = p.id AND reversed.type = 'REVERSED'
              AND reversed."createdAt" < ${cutoff}
          )
      ), allocations_as_of AS (
        SELECT pa."invoiceId", pa."paymentId", pa."customerId",
          SUM(pa.amount - COALESCE(pr.amount, 0)) AS amount
        FROM "payment_allocations" pa
        JOIN verified_as_of p
          ON p.id = pa."paymentId" AND p."customerId" = pa."customerId"
        LEFT JOIN "payment_allocation_reversals" pr
          ON pr."organizationId" = pa."organizationId"
          AND pr."paymentId" = pa."paymentId" AND pr."allocationId" = pa.id
          AND pr."createdAt" < ${cutoff}
        WHERE pa."organizationId" = ${context.organizationId}::uuid
          AND pa."createdAt" < ${cutoff}
        GROUP BY pa."invoiceId", pa."paymentId", pa."customerId"
      ), invoice_balances AS (
        SELECT i.id, i."customerId", i."grossAmount" AS gross, i."dueAt",
          i."grossAmount" - COALESCE(SUM(a.amount), 0) AS outstanding,
          GREATEST(0, (${cutoffDate}::date - i."dueAt"))::int AS days
        FROM "invoices" i
        LEFT JOIN allocations_as_of a
          ON a."invoiceId" = i.id AND a."customerId" = i."customerId"
        WHERE i."organizationId" = ${context.organizationId}::uuid
          AND i.status = 'ISSUED' AND i.currency = 'JMD' AND i."issuedAt" < ${cutoff}
        GROUP BY i.id
      ), invoice_flow_by_customer AS (
        SELECT "customerId", COUNT(*) AS invoice_count, SUM("grossAmount") AS invoiced
        FROM issued_in_flow GROUP BY "customerId"
      ), verified_flow_by_customer AS (
        SELECT "customerId", COUNT(*) AS receipt_count, SUM(amount) AS receipts
        FROM verified_in_flow GROUP BY "customerId"
      ), reversed_flow_by_customer AS (
        SELECT "customerId", COUNT(*) AS reversal_count, SUM(amount) AS reversals
        FROM reversed_in_flow GROUP BY "customerId"
      ), receivables_by_customer AS (
        SELECT "customerId",
          COUNT(*) FILTER (WHERE outstanding > 0) AS outstanding_count,
          SUM(GREATEST(outstanding, 0)) AS outstanding,
          SUM(GREATEST(-outstanding, 0)) AS over_allocated,
          SUM(GREATEST(outstanding, 0)) FILTER (WHERE days > 0) AS overdue,
          SUM(GREATEST(outstanding, 0)) FILTER (WHERE days = 0) AS current,
          SUM(GREATEST(outstanding, 0)) FILTER (WHERE days BETWEEN 1 AND 30) AS days1_to_30,
          SUM(GREATEST(outstanding, 0)) FILTER (WHERE days BETWEEN 31 AND 60) AS days31_to_60,
          SUM(GREATEST(outstanding, 0)) FILTER (WHERE days BETWEEN 61 AND 90) AS days61_to_90,
          SUM(GREATEST(outstanding, 0)) FILTER (WHERE days > 90) AS over90
        FROM invoice_balances GROUP BY "customerId"
      ), payment_balances_by_customer AS (
        SELECT p."customerId", SUM(p.amount) AS verified,
          SUM(p.amount - COALESCE(a.amount, 0)) AS unapplied
        FROM verified_as_of p
        LEFT JOIN (
          SELECT "paymentId", SUM(amount) AS amount FROM allocations_as_of GROUP BY "paymentId"
        ) a ON a."paymentId" = p.id
        GROUP BY p."customerId"
      ), customer_ids AS (
        SELECT "customerId" FROM invoice_flow_by_customer
        UNION SELECT "customerId" FROM verified_flow_by_customer
        UNION SELECT "customerId" FROM reversed_flow_by_customer
        UNION SELECT "customerId" FROM receivables_by_customer
        UNION SELECT "customerId" FROM payment_balances_by_customer
      )
    `;

    const result = await this.prisma.$transaction(
      async (tx) => {
        const [summaryRows, customerRows] = await Promise.all([
          tx.$queryRaw<
            Array<{
              issuedInvoiceCount: string;
              invoicedRevenueJmd: string;
              verifiedReceiptCount: string;
              verifiedReceiptsJmd: string;
              reversedPaymentCount: string;
              reversedPaymentsJmd: string;
              customerCount: string;
              outstandingInvoiceCount: string;
              outstandingJmd: string;
              overdueJmd: string;
              overAllocatedInvoiceCount: string;
              overAllocatedJmd: string;
              unappliedVerifiedCashJmd: string;
              currentJmd: string;
              days1To30Jmd: string;
              days31To60Jmd: string;
              days61To90Jmd: string;
              over90Jmd: string;
            }>
          >(Prisma.sql`
            ${ctes}
            SELECT
              (SELECT COUNT(*)::text FROM issued_in_flow) AS "issuedInvoiceCount",
              ROUND(COALESCE((SELECT SUM("grossAmount") FROM issued_in_flow), 0), 2)::text AS "invoicedRevenueJmd",
              (SELECT COUNT(*)::text FROM verified_in_flow) AS "verifiedReceiptCount",
              ROUND(COALESCE((SELECT SUM(amount) FROM verified_in_flow), 0), 2)::text AS "verifiedReceiptsJmd",
              (SELECT COUNT(*)::text FROM reversed_in_flow) AS "reversedPaymentCount",
              ROUND(COALESCE((SELECT SUM(amount) FROM reversed_in_flow), 0), 2)::text AS "reversedPaymentsJmd",
              (SELECT COUNT(*)::text FROM customer_ids) AS "customerCount",
              (SELECT COUNT(*)::text FROM invoice_balances WHERE outstanding > 0) AS "outstandingInvoiceCount",
              ROUND(COALESCE((SELECT SUM(GREATEST(outstanding, 0)) FROM invoice_balances), 0), 2)::text AS "outstandingJmd",
              ROUND(COALESCE((SELECT SUM(GREATEST(outstanding, 0)) FROM invoice_balances WHERE days > 0), 0), 2)::text AS "overdueJmd",
              (SELECT COUNT(*)::text FROM invoice_balances WHERE outstanding < 0) AS "overAllocatedInvoiceCount",
              ROUND(COALESCE((SELECT SUM(GREATEST(-outstanding, 0)) FROM invoice_balances), 0), 2)::text AS "overAllocatedJmd",
              ROUND(COALESCE((SELECT SUM(unapplied) FROM payment_balances_by_customer), 0), 2)::text AS "unappliedVerifiedCashJmd",
              ROUND(COALESCE((SELECT SUM(GREATEST(outstanding, 0)) FROM invoice_balances WHERE days = 0), 0), 2)::text AS "currentJmd",
              ROUND(COALESCE((SELECT SUM(GREATEST(outstanding, 0)) FROM invoice_balances WHERE days BETWEEN 1 AND 30), 0), 2)::text AS "days1To30Jmd",
              ROUND(COALESCE((SELECT SUM(GREATEST(outstanding, 0)) FROM invoice_balances WHERE days BETWEEN 31 AND 60), 0), 2)::text AS "days31To60Jmd",
              ROUND(COALESCE((SELECT SUM(GREATEST(outstanding, 0)) FROM invoice_balances WHERE days BETWEEN 61 AND 90), 0), 2)::text AS "days61To90Jmd",
              ROUND(COALESCE((SELECT SUM(GREATEST(outstanding, 0)) FROM invoice_balances WHERE days > 90), 0), 2)::text AS "over90Jmd"
          `),
          tx.$queryRaw<
            Array<{
              totalItems: bigint | number | null;
              customerId: string;
              customerCode: string;
              customerName: string;
              issuedInvoiceCount: string;
              invoicedRevenueJmd: string;
              verifiedReceiptsJmd: string;
              reversedPaymentsJmd: string;
              outstandingInvoiceCount: string;
              outstandingJmd: string;
              overdueJmd: string;
              overAllocatedJmd: string;
              unappliedVerifiedCashJmd: string;
              currentJmd: string;
              days1To30Jmd: string;
              days31To60Jmd: string;
              days61To90Jmd: string;
              over90Jmd: string;
            }>
          >(Prisma.sql`
            ${ctes}
            SELECT c.id AS "customerId", c.code AS "customerCode", c.name AS "customerName",
              COALESCE(fi.invoice_count, 0)::text AS "issuedInvoiceCount",
              ROUND(COALESCE(fi.invoiced, 0), 2)::text AS "invoicedRevenueJmd",
              ROUND(COALESCE(vf.receipts, 0), 2)::text AS "verifiedReceiptsJmd",
              ROUND(COALESCE(rf.reversals, 0), 2)::text AS "reversedPaymentsJmd",
              COALESCE(rb.outstanding_count, 0)::text AS "outstandingInvoiceCount",
              ROUND(COALESCE(rb.outstanding, 0), 2)::text AS "outstandingJmd",
              ROUND(COALESCE(rb.overdue, 0), 2)::text AS "overdueJmd",
              ROUND(COALESCE(rb.over_allocated, 0), 2)::text AS "overAllocatedJmd",
              ROUND(COALESCE(pb.unapplied, 0), 2)::text AS "unappliedVerifiedCashJmd",
              ROUND(COALESCE(rb.current, 0), 2)::text AS "currentJmd",
              ROUND(COALESCE(rb.days1_to_30, 0), 2)::text AS "days1To30Jmd",
              ROUND(COALESCE(rb.days31_to_60, 0), 2)::text AS "days31To60Jmd",
              ROUND(COALESCE(rb.days61_to_90, 0), 2)::text AS "days61To90Jmd",
              ROUND(COALESCE(rb.over90, 0), 2)::text AS "over90Jmd",
              COUNT(*) OVER() AS "totalItems"
            FROM customer_ids ids
            JOIN "customers" c ON c."organizationId" = ${context.organizationId}::uuid AND c.id = ids."customerId"
            LEFT JOIN invoice_flow_by_customer fi ON fi."customerId" = c.id
            LEFT JOIN verified_flow_by_customer vf ON vf."customerId" = c.id
            LEFT JOIN reversed_flow_by_customer rf ON rf."customerId" = c.id
            LEFT JOIN receivables_by_customer rb ON rb."customerId" = c.id
            LEFT JOIN payment_balances_by_customer pb ON pb."customerId" = c.id
            ORDER BY fi.invoiced DESC NULLS LAST, rb.outstanding DESC NULLS LAST, c.id
            LIMIT ${input.pageSize} OFFSET ${(input.page - 1) * input.pageSize}
          `),
        ]);
        const summary = summaryRows[0]!;
        const totalItems = Number(summary.customerCount);
        return {
          currency: 'JMD' as const,
          cashBasis: 'PAYMENT_VERIFICATION_TIMESTAMP' as const,
          integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING' as const,
          summary: {
            issuedInvoiceCount: summary.issuedInvoiceCount,
            invoicedRevenueJmd: summary.invoicedRevenueJmd,
            verifiedReceiptCount: summary.verifiedReceiptCount,
            verifiedReceiptsJmd: summary.verifiedReceiptsJmd,
            reversedPaymentCount: summary.reversedPaymentCount,
            reversedPaymentsJmd: summary.reversedPaymentsJmd,
            netCashMovementJmd: new Prisma.Decimal(summary.verifiedReceiptsJmd)
              .minus(summary.reversedPaymentsJmd)
              .toFixed(2),
            outstandingInvoiceCount: summary.outstandingInvoiceCount,
            outstandingJmd: summary.outstandingJmd,
            overdueJmd: summary.overdueJmd,
            overAllocatedInvoiceCount: summary.overAllocatedInvoiceCount,
            overAllocatedJmd: summary.overAllocatedJmd,
            unappliedVerifiedCashJmd: summary.unappliedVerifiedCashJmd,
            aging: {
              currentJmd: summary.currentJmd,
              days1To30Jmd: summary.days1To30Jmd,
              days31To60Jmd: summary.days31To60Jmd,
              days61To90Jmd: summary.days61To90Jmd,
              over90Jmd: summary.over90Jmd,
            },
          },
          customers: customerRows.map((row) => ({
            customerId: row.customerId,
            customerCode: row.customerCode,
            customerName: row.customerName,
            issuedInvoiceCount: row.issuedInvoiceCount,
            invoicedRevenueJmd: row.invoicedRevenueJmd,
            verifiedReceiptsJmd: row.verifiedReceiptsJmd,
            reversedPaymentsJmd: row.reversedPaymentsJmd,
            netCashMovementJmd: new Prisma.Decimal(row.verifiedReceiptsJmd)
              .minus(row.reversedPaymentsJmd)
              .toFixed(2),
            outstandingInvoiceCount: row.outstandingInvoiceCount,
            outstandingJmd: row.outstandingJmd,
            overdueJmd: row.overdueJmd,
            overAllocatedJmd: row.overAllocatedJmd,
            unappliedVerifiedCashJmd: row.unappliedVerifiedCashJmd,
            aging: {
              currentJmd: row.currentJmd,
              days1To30Jmd: row.days1To30Jmd,
              days31To60Jmd: row.days31To60Jmd,
              days61To90Jmd: row.days61To90Jmd,
              over90Jmd: row.over90Jmd,
            },
          })),
          pagination: {
            page: input.page,
            pageSize: input.pageSize,
            totalItems,
            totalPages: Math.ceil(totalItems / input.pageSize),
          },
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { report: result, metadata: financeReportMetadata(input) };
  }
}

