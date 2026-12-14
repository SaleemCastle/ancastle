import type { PaginationMeta } from './api.js';
import type { InventoryCategory, InventoryUnit } from './index.js';
import type { FlockWithMetricsV2 } from './sales-v2.js';

export const REPORT_DATE_TIME_ZONE = 'America/Jamaica' as const;

export const REPORT_TIME_GRAINS = ['DAY', 'WEEK', 'MONTH'] as const;
export type ReportTimeGrain = (typeof REPORT_TIME_GRAINS)[number];

export const REPORT_DIMENSIONS = [
    'FARM',
    'CATEGORY',
    'ATTRIBUTION',
    'INVENTORY_ITEM',
    'FLOCK',
    'CUSTOMER',
    'PRODUCT',
    'ORDER_STATE',
    'INVOICE_STATUS',
    'AGING_BUCKET',
    'DELIVERY_OUTCOME',
] as const;
export type ReportDimension = (typeof REPORT_DIMENSIONS)[number];

export const REPORT_DATE_MODES = ['CURRENT_STATE', 'PERIOD', 'AS_OF_DATE'] as const;
export type ReportDateMode = (typeof REPORT_DATE_MODES)[number];

export const REPORT_METRIC_UNITS = [
    'COUNT',
    'JMD',
    'PERCENTAGE_POINTS',
    'DAYS',
    'QUANTITY',
] as const;
export type ReportMetricUnit = (typeof REPORT_METRIC_UNITS)[number];

export const REPORT_METRIC_AVAILABILITY = ['AVAILABLE', 'PARTIAL', 'UNAVAILABLE'] as const;
export type ReportMetricAvailability = (typeof REPORT_METRIC_AVAILABILITY)[number];

export const REPORT_UNAVAILABLE_REASONS = [
    'MISSING_SOURCE_DATA',
    'INCOMPLETE_SOURCE_HISTORY',
    'MISSING_BUSINESS_DATE',
    'UNSUPPORTED_HISTORICAL_CUTOFF',
    'SOURCE_WORKFLOW_DISABLED',
    'BASIS_NOT_APPROVED',
] as const;
export type ReportUnavailableReason = (typeof REPORT_UNAVAILABLE_REASONS)[number];

export const REPORT_METRIC_DATE_BASES = [
    'BUSINESS_DATE',
    'EVENT_TIMESTAMP',
    'CURRENT_STATE',
    'AS_OF_DATE',
] as const;
export type ReportMetricDateBasis = (typeof REPORT_METRIC_DATE_BASES)[number];

export interface ReportDateRange {
    fromDate: string;
    toDate: string;
}

export interface ReportingFilters {
    fromDate?: string;
    toDate?: string;
    asOfDate?: string;
    farmId?: string;
    timeGrain?: ReportTimeGrain;
    dimensions?: ReportDimension[];
    page: number;
    pageSize: number;
}

export interface ReportMetadata {
    generatedAt: string;
    timeZone: typeof REPORT_DATE_TIME_ZONE;
    dateMode: ReportDateMode;
    period: ReportDateRange | null;
    asOfDate: string | null;
    farmId: string | null;
    timeGrain: ReportTimeGrain | null;
    dimensions: ReportDimension[];
    consistentSnapshot: true;
}

export type ReportMetric =
    | {
          key: string;
          label: string;
          unit: ReportMetricUnit;
          currency: 'JMD' | null;
          quantityUnit: InventoryUnit | 'BIRDS' | null;
          dateBasis: ReportMetricDateBasis;
          availability: 'AVAILABLE';
          value: string;
          reason: null;
      }
    | {
          key: string;
          label: string;
          unit: ReportMetricUnit;
          currency: 'JMD' | null;
          quantityUnit: InventoryUnit | 'BIRDS' | null;
          dateBasis: ReportMetricDateBasis;
          availability: 'PARTIAL';
          value: string;
          reason: ReportUnavailableReason;
      }
    | {
          key: string;
          label: string;
          unit: ReportMetricUnit;
          currency: 'JMD' | null;
          quantityUnit: InventoryUnit | 'BIRDS' | null;
          dateBasis: ReportMetricDateBasis;
          availability: 'UNAVAILABLE';
          value: null;
          reason: ReportUnavailableReason;
      };

export interface ReportPayload {
    metrics: ReportMetric[];
}

export interface ReportResponse<T> {
    data: {
        report: T;
        metadata: ReportMetadata;
    };
}

export interface PaginatedReportResponse<T> {
    data: T[];
    meta: PaginationMeta & {
        report: ReportMetadata;
    };
}

export interface InventoryPerformanceReportRow {
    item: {
        id: string;
        code: string;
        name: string;
        unit: InventoryUnit;
        category: InventoryCategory;
        lowStockThreshold: string | null;
    };
    /** Null when no movement history exists to establish a stock balance. */
    stockOnHand: string | null;
    stockAvailability: 'AVAILABLE' | 'UNAVAILABLE';
    stockReason: 'MISSING_SOURCE_DATA' | null;
    stockStatus: 'HEALTHY' | 'LOW' | 'OUT_OF_STOCK' | 'UNMONITORED' | 'UNAVAILABLE';
    movementCount: number;
    movementQuantities: {
        RECEIPT: string;
        ISSUE: string;
        ADJUSTMENT: string;
    };
    usageLast30Days: string;
}

export interface InventoryPerformanceReport {
    rows: InventoryPerformanceReportRow[];
    pagination: PaginationMeta;
    summary: {
        itemCount: number;
        lowStockItemCount: number;
        outOfStockItemCount: number;
        unmonitoredItemCount: number;
        unavailableStockItemCount: number;
    };
}

export interface FlockPerformanceReport {
    rows: FlockWithMetricsV2[];
    pagination: PaginationMeta;
}

export interface SalesPerformanceReport {
    fulfilmentFarmScope: 'ACCESSIBLE_FARMS';
    summary: {
        confirmedOrderCount: string;
        cancelledOrderCount: string;
        confirmedOrderValueJmd: string;
        fulfilledValueJmd: string;
    };
    customers: Array<{
        customerId: string;
        customerCode: string;
        customerName: string;
        confirmedOrderCount: string;
        confirmedOrderValueJmd: string;
        fulfilledValueJmd: string;
    }>;
    products: Array<{
        productId: string;
        productCode: string;
        productName: string;
        kind: 'POULTRY' | 'PRODUCE';
        unit: InventoryUnit;
        orderedQuantity: string;
        fulfilledQuantity: string;
        confirmedOrderValueJmd: string;
        fulfilledValueJmd: string;
    }>;
    customerPagination: PaginationMeta;
    productPagination: PaginationMeta;
}

export interface FinancePerformanceReport {
    currency: 'JMD';
    cashBasis: 'PAYMENT_VERIFICATION_TIMESTAMP';
    integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING';
    summary: {
        issuedInvoiceCount: string;
        invoicedRevenueJmd: string;
        verifiedReceiptCount: string;
        verifiedReceiptsJmd: string;
        reversedPaymentCount: string;
        reversedPaymentsJmd: string;
        netCashMovementJmd: string;
        outstandingInvoiceCount: string;
        outstandingJmd: string;
        overdueJmd: string;
        overAllocatedInvoiceCount: string;
        overAllocatedJmd: string;
        unappliedVerifiedCashJmd: string;
        aging: {
            currentJmd: string;
            days1To30Jmd: string;
            days31To60Jmd: string;
            days61To90Jmd: string;
            over90Jmd: string;
        };
    };
    customers: Array<{
        customerId: string;
        customerCode: string;
        customerName: string;
        issuedInvoiceCount: string;
        invoicedRevenueJmd: string;
        verifiedReceiptsJmd: string;
        reversedPaymentsJmd: string;
        netCashMovementJmd: string;
        outstandingInvoiceCount: string;
        outstandingJmd: string;
        overdueJmd: string;
        overAllocatedJmd: string;
        unappliedVerifiedCashJmd: string;
        aging: {
            currentJmd: string;
            days1To30Jmd: string;
            days31To60Jmd: string;
            days61To90Jmd: string;
            over90Jmd: string;
        };
    }>;
    pagination: PaginationMeta;
}

export interface ExpensePerformanceReport {
    currency: 'JMD';
    costRecognition: 'POSTED_EXPENSE_OCCURRENCE_DATE';
    paymentBasis: 'RECORDED_EXPENSE_PAYMENT_EVENTS';
    integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING';
    summary: {
        postedExpenseCount: string;
        recognizedCostJmd: string;
        farmAttributedCostJmd: string;
        sharedUnallocatedCostJmd: string;
        recordedCashPaymentsJmd: string;
        undatedCashPaymentsJmd: string;
        flockAttributedCost: ReportMetric;
        profitability: ReportMetric;
    };
    byCategory: Array<{ categoryId: string; categoryName: string; amountJmd: string }>;
    byFarm: Array<{ farmId: string; farmName: string; amountJmd: string }>;
}

export interface DeliveryPerformanceReport {
    farmScope: 'AUTHORIZED_FARM';
    currency: 'JMD';
    integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING';
    summary: {
        runCount: string;
        plannedRunCount: string;
        readyRunCount: string;
        inTransitRunCount: string;
        completedRunCount: string;
        partiallyCompletedRunCount: string;
        failedRunCount: string;
        cancelledRunCount: string;
        terminalRunCount: string;
        stopCount: string;
        completedStopCount: string;
        partiallyCompletedStopCount: string;
        failedStopCount: string;
        onTimeEligibleStopCount: string;
        onTimeCompletionRate: ReportMetric;
        attributedPostedRunCostsJmd: string;
    };
    byScheduledDate: Array<{
        scheduledDate: string;
        runCount: string;
        completedRunCount: string;
        partiallyCompletedRunCount: string;
        failedRunCount: string;
        stopCount: string;
        completedStopCount: string;
        partiallyCompletedStopCount: string;
        failedStopCount: string;
    }>;
    costsByOccurredDate: Array<{ occurredOn: string; amountJmd: string }>;
    costsByRun: Array<{ deliveryRunId: string; scheduledDate: string; amountJmd: string }>;
}

