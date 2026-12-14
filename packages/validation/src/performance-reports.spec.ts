import { describe, expect, it } from 'vitest';
import {
    flockPerformanceReportQuerySchema,
    financePerformanceReportQuerySchema,
    financePerformanceReportResponseSchema,
    expensePerformanceReportResponseSchema,
    deliveryPerformanceReportResponseSchema,
    inventoryPerformanceReportQuerySchema,
    inventoryPerformanceReportResponseSchema,
    salesPerformanceReportQuerySchema,
    salesPerformanceReportResponseSchema,
} from './performance-reports.js';

describe('performance reporting contracts', () => {
    it('validates delivery run/stop denominators, exact costs and on-time metric availability', () => {
        const response = {
            data: {
                report: {
                    farmScope: 'AUTHORIZED_FARM',
                    currency: 'JMD',
                    integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING',
                    summary: {
                        runCount: '1',
                        plannedRunCount: '0',
                        readyRunCount: '0',
                        inTransitRunCount: '0',
                        completedRunCount: '1',
                        partiallyCompletedRunCount: '0',
                        failedRunCount: '0',
                        cancelledRunCount: '0',
                        terminalRunCount: '1',
                        stopCount: '1',
                        completedStopCount: '1',
                        partiallyCompletedStopCount: '0',
                        failedStopCount: '0',
                        onTimeEligibleStopCount: '1',
                        onTimeCompletionRate: {
                            key: 'on_time_completion_rate',
                            label: 'On-time completion rate',
                            unit: 'PERCENTAGE_POINTS',
                            currency: null,
                            quantityUnit: null,
                            dateBasis: 'BUSINESS_DATE',
                            availability: 'AVAILABLE',
                            value: '100.00',
                            reason: null,
                        },
                        attributedPostedRunCostsJmd: '42.00',
                    },
                    byScheduledDate: [
                        {
                            scheduledDate: '2026-12-10',
                            runCount: '1',
                            completedRunCount: '1',
                            partiallyCompletedRunCount: '0',
                            failedRunCount: '0',
                            stopCount: '1',
                            completedStopCount: '1',
                            partiallyCompletedStopCount: '0',
                            failedStopCount: '0',
                        },
                    ],
                    costsByOccurredDate: [{ occurredOn: '2026-12-10', amountJmd: '42.00' }],
                    costsByRun: [
                        {
                            deliveryRunId: '00000000-0000-4000-8000-000000000001',
                            scheduledDate: '2026-12-10',
                            amountJmd: '42.00',
                        },
                    ],
                },
                metadata: {
                    generatedAt: '2026-12-14T12:00:00.000Z',
                    timeZone: 'America/Jamaica',
                    dateMode: 'CURRENT_STATE',
                    period: null,
                    asOfDate: null,
                    farmId: '00000000-0000-4000-8000-000000000002',
                    timeGrain: null,
                    dimensions: ['DELIVERY_OUTCOME', 'FARM'],
                    consistentSnapshot: true,
                },
            },
        };
        expect(deliveryPerformanceReportResponseSchema.parse(response)).toEqual(response);
        expect(
            deliveryPerformanceReportResponseSchema.safeParse({
                ...response,
                data: {
                    ...response.data,
                    report: {
                        ...response.data.report,
                        summary: {
                            ...response.data.report.summary,
                            attributedPostedRunCostsJmd: '42',
                        },
                    },
                },
            }).success,
        ).toBe(false);
    });

    it('requires exact expense totals and explicit unavailable profitability metrics', () => {
        const response = {
            data: {
                report: {
                    currency: 'JMD',
                    costRecognition: 'POSTED_EXPENSE_OCCURRENCE_DATE',
                    paymentBasis: 'RECORDED_EXPENSE_PAYMENT_EVENTS',
                    integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING',
                    summary: {
                        postedExpenseCount: '1',
                        recognizedCostJmd: '12.50',
                        farmAttributedCostJmd: '12.50',
                        sharedUnallocatedCostJmd: '0.00',
                        recordedCashPaymentsJmd: '5.00',
                        undatedCashPaymentsJmd: '0.00',
                        flockAttributedCost: {
                            key: 'flock_attributed_cost',
                            label: 'Flock cost',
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
                    byCategory: [],
                    byFarm: [],
                },
                metadata: {
                    generatedAt: '2026-12-14T12:00:00.000Z',
                    timeZone: 'America/Jamaica',
                    dateMode: 'CURRENT_STATE',
                    period: null,
                    asOfDate: null,
                    farmId: null,
                    timeGrain: null,
                    dimensions: ['CATEGORY', 'FARM', 'ATTRIBUTION'],
                    consistentSnapshot: true,
                },
            },
        };
        expect(expensePerformanceReportResponseSchema.parse(response)).toEqual(response);
        expect(
            expensePerformanceReportResponseSchema.safeParse({
                ...response,
                data: {
                    ...response.data,
                    report: {
                        ...response.data.report,
                        summary: { ...response.data.report.summary, recognizedCostJmd: '12.5' },
                    },
                },
            }).success,
        ).toBe(false);
    });

    it('defaults inventory pagination and rejects a farm selector outside the path scope', () => {
        expect(inventoryPerformanceReportQuerySchema.parse({})).toEqual({
            page: 1,
            pageSize: 20,
        });

        expect(
            inventoryPerformanceReportQuerySchema.safeParse({ farmId: 'foreign-farm' }).success,
        ).toBe(false);
    });

    it('allows an omitted flock age date and rejects invalid calendar dates', () => {
        expect(flockPerformanceReportQuerySchema.parse({})).toEqual({
            page: 1,
            pageSize: 20,
        });
        expect(
            flockPerformanceReportQuerySchema.safeParse({
                ageAndMaturityAsOfDate: '2026-02-30',
            }).success,
        ).toBe(false);
    });

    it('validates bounded inclusive sales periods and disjoint as-of mode', () => {
        expect(salesPerformanceReportQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
        expect(
            salesPerformanceReportQuerySchema.safeParse({ fromDate: '2026-01-01' }).success,
        ).toBe(false);
        expect(
            salesPerformanceReportQuerySchema.safeParse({
                fromDate: '2025-01-01',
                toDate: '2026-01-02',
            }).success,
        ).toBe(false);
        expect(
            salesPerformanceReportQuerySchema.safeParse({
                fromDate: '2026-01-01',
                toDate: '2026-01-02',
                asOfDate: '2026-01-02',
            }).success,
        ).toBe(false);
        expect(salesPerformanceReportQuerySchema.parse({ asOfDate: '2026-01-02' })).toMatchObject({
            asOfDate: '2026-01-02',
        });
    });

    it('uses the same bounded date scopes for finance reports', () => {
        expect(financePerformanceReportQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
        expect(
            financePerformanceReportQuerySchema.safeParse({
                fromDate: '2026-01-01',
                toDate: '2026-01-02',
                asOfDate: '2026-01-02',
            }).success,
        ).toBe(false);
        expect(
            financePerformanceReportQuerySchema.safeParse({
                fromDate: '2026-01-03',
                toDate: '2026-01-02',
            }).success,
        ).toBe(false);
    });

    it('requires exact JMD values and explicit historical integrity status', () => {
        const amount = {
            issuedInvoiceCount: '1',
            invoicedRevenueJmd: '100.00',
            verifiedReceiptCount: '1',
            verifiedReceiptsJmd: '25.00',
            reversedPaymentCount: '0',
            reversedPaymentsJmd: '0.00',
            netCashMovementJmd: '25.00',
            outstandingInvoiceCount: '1',
            outstandingJmd: '75.00',
            overdueJmd: '0.00',
            overAllocatedInvoiceCount: '0',
            overAllocatedJmd: '0.00',
            unappliedVerifiedCashJmd: '0.00',
            aging: {
                currentJmd: '75.00',
                days1To30Jmd: '0.00',
                days31To60Jmd: '0.00',
                days61To90Jmd: '0.00',
                over90Jmd: '0.00',
            },
        };
        const response = {
            data: {
                report: {
                    currency: 'JMD',
                    cashBasis: 'PAYMENT_VERIFICATION_TIMESTAMP',
                    integrityStatus: 'HISTORICAL_PREFLIGHT_PENDING',
                    summary: amount,
                    customers: [
                        {
                            customerId: '00000000-0000-4000-8000-000000000001',
                            customerCode: 'CUS-1',
                            customerName: 'Customer',
                            issuedInvoiceCount: '1',
                            invoicedRevenueJmd: '100.00',
                            verifiedReceiptsJmd: '25.00',
                            reversedPaymentsJmd: '0.00',
                            netCashMovementJmd: '25.00',
                            outstandingInvoiceCount: '1',
                            outstandingJmd: '75.00',
                            overdueJmd: '0.00',
                            overAllocatedJmd: '0.00',
                            unappliedVerifiedCashJmd: '0.00',
                            aging: amount.aging,
                        },
                    ],
                    pagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
                },
                metadata: {
                    generatedAt: '2026-12-13T12:00:00.000Z',
                    timeZone: 'America/Jamaica',
                    dateMode: 'CURRENT_STATE',
                    period: null,
                    asOfDate: null,
                    farmId: null,
                    timeGrain: null,
                    dimensions: ['CUSTOMER', 'AGING_BUCKET'],
                    consistentSnapshot: true,
                },
            },
        };
        expect(financePerformanceReportResponseSchema.parse(response)).toEqual(response);
        expect(
            financePerformanceReportResponseSchema.safeParse({
                ...response,
                data: {
                    ...response.data,
                    report: {
                        ...response.data.report,
                        summary: { ...amount, outstandingJmd: '75' },
                    },
                },
            }).success,
        ).toBe(false);
    });

    it('requires exact JMD strings and explicit accessible-farm fulfilment scope', () => {
        const response = {
            data: {
                report: {
                    fulfilmentFarmScope: 'ACCESSIBLE_FARMS',
                    summary: {
                        confirmedOrderCount: '2',
                        cancelledOrderCount: '1',
                        confirmedOrderValueJmd: '1200.00',
                        fulfilledValueJmd: '600.00',
                    },
                    customers: [
                        {
                            customerId: '00000000-0000-4000-8000-000000000001',
                            customerCode: 'CUS-1',
                            customerName: 'Customer',
                            confirmedOrderCount: '2',
                            confirmedOrderValueJmd: '1200.00',
                            fulfilledValueJmd: '600.00',
                        },
                    ],
                    products: [
                        {
                            productId: '00000000-0000-4000-8000-000000000002',
                            productCode: 'PRD-1',
                            productName: 'Eggs',
                            kind: 'PRODUCE',
                            unit: 'EACH',
                            orderedQuantity: '12.000',
                            fulfilledQuantity: '6.000',
                            confirmedOrderValueJmd: '1200.00',
                            fulfilledValueJmd: '600.00',
                        },
                    ],
                    customerPagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
                    productPagination: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
                },
                metadata: {
                    generatedAt: '2026-12-13T12:00:00.000Z',
                    timeZone: 'America/Jamaica',
                    dateMode: 'CURRENT_STATE',
                    period: null,
                    asOfDate: null,
                    farmId: null,
                    timeGrain: null,
                    dimensions: ['CUSTOMER', 'PRODUCT'],
                    consistentSnapshot: true,
                },
            },
        };
        expect(salesPerformanceReportResponseSchema.parse(response)).toEqual(response);
        expect(
            salesPerformanceReportResponseSchema.safeParse({
                ...response,
                data: {
                    ...response.data,
                    report: {
                        ...response.data.report,
                        summary: { ...response.data.report.summary, fulfilledValueJmd: '600' },
                    },
                },
            }).success,
        ).toBe(false);
        expect(
            salesPerformanceReportResponseSchema.safeParse({
                ...response,
                data: {
                    ...response.data,
                    report: {
                        ...response.data.report,
                        fulfilmentFarmScope: undefined,
                    },
                },
            }).success,
        ).toBe(false);
    });

    it('accepts a known zero balance and requires missing history to be explicit', () => {
        const response = {
            data: {
                report: {
                    rows: [
                        {
                            item: {
                                id: '00000000-0000-4000-8000-000000000001',
                                code: 'INV-1',
                                name: 'Feed',
                                unit: 'KG',
                                category: 'FEED',
                                lowStockThreshold: null,
                            },
                            stockOnHand: '0',
                            stockAvailability: 'AVAILABLE',
                            stockReason: null,
                            stockStatus: 'OUT_OF_STOCK',
                            movementCount: 2,
                            movementQuantities: { RECEIPT: '5', ISSUE: '-5', ADJUSTMENT: '0' },
                            usageLast30Days: '0',
                        },
                        {
                            item: {
                                id: '00000000-0000-4000-8000-000000000002',
                                code: 'INV-2',
                                name: 'Starter feed',
                                unit: 'KG',
                                category: 'FEED',
                                lowStockThreshold: null,
                            },
                            stockOnHand: null,
                            stockAvailability: 'UNAVAILABLE',
                            stockReason: 'MISSING_SOURCE_DATA',
                            stockStatus: 'UNAVAILABLE',
                            movementCount: 0,
                            movementQuantities: { RECEIPT: '0', ISSUE: '0', ADJUSTMENT: '0' },
                            usageLast30Days: '0',
                        },
                    ],
                    pagination: { page: 1, pageSize: 20, totalItems: 2, totalPages: 1 },
                    summary: {
                        itemCount: 2,
                        lowStockItemCount: 0,
                        outOfStockItemCount: 1,
                        unmonitoredItemCount: 0,
                        unavailableStockItemCount: 1,
                    },
                },
                metadata: {
                    generatedAt: '2026-12-13T12:00:00.000Z',
                    timeZone: 'America/Jamaica',
                    dateMode: 'CURRENT_STATE',
                    period: null,
                    asOfDate: null,
                    farmId: '00000000-0000-4000-8000-000000000003',
                    timeGrain: null,
                    dimensions: ['INVENTORY_ITEM'],
                    consistentSnapshot: true,
                },
            },
        };

        expect(inventoryPerformanceReportResponseSchema.parse(response)).toEqual(response);
        expect(
            inventoryPerformanceReportResponseSchema.safeParse({
                ...response,
                data: {
                    ...response.data,
                    report: {
                        ...response.data.report,
                        rows: [{ ...response.data.report.rows[1], stockOnHand: '0' }],
                    },
                },
            }).success,
        ).toBe(false);
    });
});

