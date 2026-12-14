import { describe, expect, it } from 'vitest';
import {
    flockPerformanceReportQuerySchema,
    inventoryPerformanceReportQuerySchema,
    inventoryPerformanceReportResponseSchema,
} from './performance-reports.js';

describe('performance reporting contracts', () => {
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
