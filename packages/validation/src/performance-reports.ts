import { z } from 'zod';
import { INVENTORY_CATEGORIES, INVENTORY_UNITS } from '@ancastle/types';
import { paginationMetaSchema, paginationQuerySchema } from './pagination.js';
import { reportMetadataSchema } from './reporting.js';
import { flockWithMetricsV2Schema } from './sales-v2.js';

export const inventoryPerformanceReportQuerySchema = paginationQuerySchema
    .pick({ page: true, pageSize: true })
    .strict();

export const flockPerformanceReportQuerySchema = paginationQuerySchema
    .extend({ ageAndMaturityAsOfDate: z.iso.date().optional() })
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
