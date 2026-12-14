import { z } from 'zod';
import { INVENTORY_CATEGORIES, INVENTORY_UNITS } from '@ancastle/types';
import { paginationMetaSchema, paginationQuerySchema } from './pagination.js';
import { reportMetadataSchema, reportMetricSchema } from './reporting.js';
import { flockWithMetricsV2Schema } from './sales-v2.js';

export const inventoryPerformanceReportQuerySchema = paginationQuerySchema
    .pick({ page: true, pageSize: true })
    .strict();

export const flockPerformanceReportQuerySchema = paginationQuerySchema
    .extend({ ageAndMaturityAsOfDate: z.iso.date().optional() })
    .strict();

export const salesPerformanceReportQuerySchema = z
    .object({
        fromDate: z.iso.date().optional(),
        toDate: z.iso.date().optional(),
        asOfDate: z.iso.date().optional(),
        page: paginationQuerySchema.shape.page,
        pageSize: paginationQuerySchema.shape.pageSize,
    })
    .strict()
    .superRefine((value, context) => {
        const hasFrom = value.fromDate !== undefined;
        const hasTo = value.toDate !== undefined;
        if (hasFrom !== hasTo) {
            context.addIssue({
                code: 'custom',
                path: [hasFrom ? 'toDate' : 'fromDate'],
                message: 'Both fromDate and toDate are required for a reporting period',
            });
        }
        if (value.asOfDate && (hasFrom || hasTo)) {
            context.addIssue({
                code: 'custom',
                path: ['asOfDate'],
                message: 'asOfDate cannot be combined with a reporting period',
            });
        }
        if (hasFrom && hasTo) {
            if (value.fromDate! > value.toDate!) {
                context.addIssue({
                    code: 'custom',
                    path: ['toDate'],
                    message: 'toDate must be on or after fromDate',
                });
            }
            const from = new Date(`${value.fromDate}T00:00:00Z`).getTime();
            const to = new Date(`${value.toDate}T00:00:00Z`).getTime();
            if ((to - from) / 86_400_000 > 365) {
                context.addIssue({
                    code: 'custom',
                    path: ['toDate'],
                    message: 'Reporting periods cannot exceed 366 calendar days',
                });
            }
        }
    });

export const financePerformanceReportQuerySchema = salesPerformanceReportQuerySchema;
export const deliveryPerformanceReportQuerySchema = salesPerformanceReportQuerySchema;

const exactDecimal = z.string().regex(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/);
const exactJmd = z.string().regex(/^-?(?:0|[1-9][0-9]*)\.[0-9]{2}$/);
export const salesPerformanceReportResponseSchema = z
    .object({
        data: z
            .object({
                report: z
                    .object({
                        fulfilmentFarmScope: z.literal('ACCESSIBLE_FARMS'),
                        summary: z
                            .object({
                                confirmedOrderCount: z.string().regex(/^[0-9]+$/),
                                cancelledOrderCount: z.string().regex(/^[0-9]+$/),
                                confirmedOrderValueJmd: exactJmd,
                                fulfilledValueJmd: exactJmd,
                            })
                            .strict(),
                        customers: z.array(
                            z
                                .object({
                                    customerId: z.uuid(),
                                    customerCode: z.string(),
                                    customerName: z.string(),
                                    confirmedOrderCount: z.string().regex(/^[0-9]+$/),
                                    confirmedOrderValueJmd: exactJmd,
                                    fulfilledValueJmd: exactJmd,
                                })
                                .strict(),
                        ),
                        products: z.array(
                            z
                                .object({
                                    productId: z.uuid(),
                                    productCode: z.string(),
                                    productName: z.string(),
                                    kind: z.enum(['POULTRY', 'PRODUCE']),
                                    unit: z.enum(INVENTORY_UNITS),
                                    orderedQuantity: exactDecimal,
                                    fulfilledQuantity: exactDecimal,
                                    confirmedOrderValueJmd: exactJmd,
                                    fulfilledValueJmd: exactJmd,
                                })
                                .strict(),
                        ),
                        customerPagination: paginationMetaSchema,
                        productPagination: paginationMetaSchema,
                    })
                    .strict(),
                metadata: reportMetadataSchema,
            })
            .strict(),
    })
    .strict();

const financeAgingSchema = z
    .object({
        currentJmd: exactJmd,
        days1To30Jmd: exactJmd,
        days31To60Jmd: exactJmd,
        days61To90Jmd: exactJmd,
        over90Jmd: exactJmd,
    })
    .strict();
const financeCustomerSchema = z
    .object({
        customerId: z.uuid(),
        customerCode: z.string(),
        customerName: z.string(),
        issuedInvoiceCount: z.string().regex(/^[0-9]+$/),
        invoicedRevenueJmd: exactJmd,
        verifiedReceiptsJmd: exactJmd,
        reversedPaymentsJmd: exactJmd,
        netCashMovementJmd: exactJmd,
        outstandingInvoiceCount: z.string().regex(/^[0-9]+$/),
        outstandingJmd: exactJmd,
        overdueJmd: exactJmd,
        overAllocatedJmd: exactJmd,
        unappliedVerifiedCashJmd: exactJmd,
        aging: financeAgingSchema,
    })
    .strict();

export const financePerformanceReportResponseSchema = z
    .object({
        data: z
            .object({
                report: z
                    .object({
                        currency: z.literal('JMD'),
                        cashBasis: z.literal('PAYMENT_VERIFICATION_TIMESTAMP'),
                        integrityStatus: z.literal('HISTORICAL_PREFLIGHT_PENDING'),
                        summary: z
                            .object({
                                issuedInvoiceCount: z.string().regex(/^[0-9]+$/),
                                invoicedRevenueJmd: exactJmd,
                                verifiedReceiptCount: z.string().regex(/^[0-9]+$/),
                                verifiedReceiptsJmd: exactJmd,
                                reversedPaymentCount: z.string().regex(/^[0-9]+$/),
                                reversedPaymentsJmd: exactJmd,
                                netCashMovementJmd: exactJmd,
                                outstandingInvoiceCount: z.string().regex(/^[0-9]+$/),
                                outstandingJmd: exactJmd,
                                overdueJmd: exactJmd,
                                overAllocatedInvoiceCount: z.string().regex(/^[0-9]+$/),
                                overAllocatedJmd: exactJmd,
                                unappliedVerifiedCashJmd: exactJmd,
                                aging: financeAgingSchema,
                            })
                            .strict(),
                        customers: z.array(financeCustomerSchema),
                        pagination: paginationMetaSchema,
                    })
                    .strict(),
                metadata: reportMetadataSchema,
            })
            .strict(),
    })
    .strict();

export const expensePerformanceReportResponseSchema = z
    .object({
        data: z
            .object({
                report: z
                    .object({
                        currency: z.literal('JMD'),
                        costRecognition: z.literal('POSTED_EXPENSE_OCCURRENCE_DATE'),
                        paymentBasis: z.literal('RECORDED_EXPENSE_PAYMENT_EVENTS'),
                        integrityStatus: z.literal('HISTORICAL_PREFLIGHT_PENDING'),
                        summary: z
                            .object({
                                postedExpenseCount: z.string().regex(/^[0-9]+$/),
                                recognizedCostJmd: exactJmd,
                                farmAttributedCostJmd: exactJmd,
                                sharedUnallocatedCostJmd: exactJmd,
                                recordedCashPaymentsJmd: exactJmd,
                                undatedCashPaymentsJmd: exactJmd,
                                flockAttributedCost: reportMetricSchema,
                                profitability: reportMetricSchema,
                            })
                            .strict(),
                        byCategory: z.array(
                            z
                                .object({
                                    categoryId: z.uuid(),
                                    categoryName: z.string().min(1),
                                    amountJmd: exactJmd,
                                })
                                .strict(),
                        ),
                        byFarm: z.array(
                            z
                                .object({
                                    farmId: z.uuid(),
                                    farmName: z.string().min(1),
                                    amountJmd: exactJmd,
                                })
                                .strict(),
                        ),
                    })
                    .strict(),
                metadata: reportMetadataSchema,
            })
            .strict(),
    })
    .strict();

export const deliveryPerformanceReportResponseSchema = z
    .object({
        data: z
            .object({
                report: z
                    .object({
                        farmScope: z.literal('AUTHORIZED_FARM'),
                        currency: z.literal('JMD'),
                        integrityStatus: z.literal('HISTORICAL_PREFLIGHT_PENDING'),
                        summary: z
                            .object({
                                runCount: z.string().regex(/^[0-9]+$/),
                                plannedRunCount: z.string().regex(/^[0-9]+$/),
                                readyRunCount: z.string().regex(/^[0-9]+$/),
                                inTransitRunCount: z.string().regex(/^[0-9]+$/),
                                completedRunCount: z.string().regex(/^[0-9]+$/),
                                partiallyCompletedRunCount: z.string().regex(/^[0-9]+$/),
                                failedRunCount: z.string().regex(/^[0-9]+$/),
                                cancelledRunCount: z.string().regex(/^[0-9]+$/),
                                terminalRunCount: z.string().regex(/^[0-9]+$/),
                                stopCount: z.string().regex(/^[0-9]+$/),
                                completedStopCount: z.string().regex(/^[0-9]+$/),
                                partiallyCompletedStopCount: z.string().regex(/^[0-9]+$/),
                                failedStopCount: z.string().regex(/^[0-9]+$/),
                                onTimeEligibleStopCount: z.string().regex(/^[0-9]+$/),
                                onTimeCompletionRate: reportMetricSchema,
                                attributedPostedRunCostsJmd: exactJmd,
                            })
                            .strict(),
                        byScheduledDate: z.array(
                            z
                                .object({
                                    scheduledDate: z.iso.date(),
                                    runCount: z.string().regex(/^[0-9]+$/),
                                    completedRunCount: z.string().regex(/^[0-9]+$/),
                                    partiallyCompletedRunCount: z.string().regex(/^[0-9]+$/),
                                    failedRunCount: z.string().regex(/^[0-9]+$/),
                                    stopCount: z.string().regex(/^[0-9]+$/),
                                    completedStopCount: z.string().regex(/^[0-9]+$/),
                                    partiallyCompletedStopCount: z.string().regex(/^[0-9]+$/),
                                    failedStopCount: z.string().regex(/^[0-9]+$/),
                                })
                                .strict(),
                        ),
                        costsByOccurredDate: z.array(
                            z.object({ occurredOn: z.iso.date(), amountJmd: exactJmd }).strict(),
                        ),
                        costsByRun: z.array(
                            z
                                .object({
                                    deliveryRunId: z.uuid(),
                                    scheduledDate: z.iso.date(),
                                    amountJmd: exactJmd,
                                })
                                .strict(),
                        ),
                    })
                    .strict(),
                metadata: reportMetadataSchema,
            })
            .strict(),
    })
    .strict();

export const inventoryPerformanceReportRowSchema = z
    .object({
        item: z
            .object({
                id: z.uuid(),
                code: z.string(),
                name: z.string(),
                unit: z.enum(INVENTORY_UNITS),
                category: z.enum(INVENTORY_CATEGORIES),
                lowStockThreshold: z.string().nullable(),
            })
            .strict(),
        stockOnHand: z.string().nullable(),
        stockAvailability: z.enum(['AVAILABLE', 'UNAVAILABLE']),
        stockReason: z.enum(['MISSING_SOURCE_DATA']).nullable(),
        stockStatus: z.enum(['HEALTHY', 'LOW', 'OUT_OF_STOCK', 'UNMONITORED', 'UNAVAILABLE']),
        movementCount: z.number().int().nonnegative(),
        movementQuantities: z
            .object({
                RECEIPT: z.string().regex(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/),
                ISSUE: z.string().regex(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/),
                ADJUSTMENT: z.string().regex(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/),
            })
            .strict(),
        usageLast30Days: z.string(),
    })
    .strict()
    .superRefine((row, context) => {
        for (const key of ['stockOnHand', 'usageLast30Days'] as const) {
            const quantity = row[key];
            if (quantity !== null && !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(quantity)) {
                context.addIssue({
                    code: 'custom',
                    path: [key],
                    message: 'Quantity must be an exact decimal string',
                });
            }
        }
        if (row.stockAvailability === 'AVAILABLE') {
            if (
                row.stockOnHand === null ||
                row.stockReason !== null ||
                row.movementCount === 0 ||
                row.stockStatus === 'UNAVAILABLE'
            ) {
                context.addIssue({
                    code: 'custom',
                    path: ['stockAvailability'],
                    message: 'Available stock requires movement history and an exact balance',
                });
            }
        } else if (
            row.stockOnHand !== null ||
            row.stockReason !== 'MISSING_SOURCE_DATA' ||
            row.movementCount !== 0 ||
            row.stockStatus !== 'UNAVAILABLE'
        ) {
            context.addIssue({
                code: 'custom',
                path: ['stockAvailability'],
                message: 'Unavailable stock must not expose a numeric balance',
            });
        }
    });

export const inventoryPerformanceReportResponseSchema = z
    .object({
        data: z
            .object({
                report: z
                    .object({
                        rows: z.array(inventoryPerformanceReportRowSchema),
                        pagination: paginationMetaSchema,
                        summary: z
                            .object({
                                itemCount: z.number().int().nonnegative(),
                                lowStockItemCount: z.number().int().nonnegative(),
                                outOfStockItemCount: z.number().int().nonnegative(),
                                unmonitoredItemCount: z.number().int().nonnegative(),
                                unavailableStockItemCount: z.number().int().nonnegative(),
                            })
                            .strict(),
                    })
                    .strict(),
                metadata: reportMetadataSchema,
            })
            .strict(),
    })
    .strict();

export const flockPerformanceReportResponseSchema = z
    .object({
        data: z
            .object({
                report: z
                    .object({
                        rows: z.array(flockWithMetricsV2Schema),
                        pagination: paginationMetaSchema,
                    })
                    .strict(),
                metadata: reportMetadataSchema,
            })
            .strict(),
    })
    .strict();

export type InventoryPerformanceReportQuery = z.infer<typeof inventoryPerformanceReportQuerySchema>;
export type FlockPerformanceReportQuery = z.infer<typeof flockPerformanceReportQuerySchema>;
export type SalesPerformanceReportQuery = z.infer<typeof salesPerformanceReportQuerySchema>;
export type FinancePerformanceReportQuery = z.infer<typeof financePerformanceReportQuerySchema>;
export type DeliveryPerformanceReportQuery = z.infer<typeof deliveryPerformanceReportQuerySchema>;

