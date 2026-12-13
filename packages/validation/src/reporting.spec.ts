import { describe, expect, it } from 'vitest';
import {
    paginatedReportResponseSchema,
    reportMetadataSchema,
    reportMetricSchema,
    reportingFilterSchema,
} from './reporting.js';

const metric = {
    key: 'total_invoiced',
    label: 'Total invoiced',
    unit: 'JMD',
    currency: 'JMD',
    quantityUnit: null,
    dateBasis: 'CURRENT_STATE',
    availability: 'AVAILABLE',
    value: '0.00',
    reason: null,
} as const;

const metadata = {
    generatedAt: '2026-12-13T15:00:00.000Z',
    timeZone: 'America/Jamaica',
    dateMode: 'CURRENT_STATE',
    period: null,
    asOfDate: null,
    farmId: null,
    timeGrain: null,
    dimensions: [],
    consistentSnapshot: true,
} as const;

describe('reporting contracts', () => {
    it('defaults pagination and accepts a bounded inclusive date period', () => {
        const parsed = reportingFilterSchema.parse({
            fromDate: '2025-12-31',
            toDate: '2026-12-31',
            farmId: '123e4567-e89b-12d3-a456-426614174000',
            dimensions: ['FARM', 'CATEGORY'],
        });

        expect(parsed).toMatchObject({
            page: 1,
            pageSize: 20,
            fromDate: '2025-12-31',
            toDate: '2026-12-31',
            dimensions: ['FARM', 'CATEGORY'],
        });
    });

    it.each([
        [{ fromDate: '2026-01-01' }, 'toDate'],
        [{ toDate: '2026-01-01' }, 'fromDate'],
        [{ fromDate: '2026-02-01', toDate: '2026-01-31' }, 'toDate'],
        [{ fromDate: '2025-01-01', toDate: '2026-01-02' }, 'toDate'],
        [{ fromDate: '2026-01-01', toDate: '2026-01-02', asOfDate: '2026-01-02' }, 'asOfDate'],
        [{ dimensions: ['FARM', 'FARM'] }, 'dimensions'],
        [{ unknown: 'reject' }, 'unknown'],
        [{ page: 0 }, 'page'],
        [{ pageSize: 101 }, 'pageSize'],
        [{ farmId: 'not-a-uuid' }, 'farmId'],
    ])('rejects invalid filter %j', (input, path) => {
        const result = reportingFilterSchema.safeParse(input);
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(
                result.error.issues.some((issue) =>
                    path === 'unknown'
                        ? issue.code === 'unrecognized_keys'
                        : issue.path[0] === path,
                ),
            ).toBe(true);
        }
    });

    it('accepts an as-of filter without mixing it with a period', () => {
        expect(reportingFilterSchema.parse({ asOfDate: '2026-12-13' })).toMatchObject({
            asOfDate: '2026-12-13',
            page: 1,
            pageSize: 20,
        });
    });

    it('distinguishes an available zero from an unavailable metric', () => {
        expect(reportMetricSchema.parse(metric)).toMatchObject({
            availability: 'AVAILABLE',
            value: '0.00',
        });
        expect(
            reportMetricSchema.parse({
                ...metric,
                availability: 'UNAVAILABLE',
                value: null,
                reason: 'INCOMPLETE_SOURCE_HISTORY',
            }),
        ).toMatchObject({ availability: 'UNAVAILABLE', value: null });
    });

    it.each([
        [{ ...metric, value: '0' }],
        [{ ...metric, value: '1.005' }],
        [{ ...metric, value: '1e3' }],
        [{ ...metric, availability: 'AVAILABLE', value: null }],
        [{ ...metric, availability: 'UNAVAILABLE', value: '0.00', reason: 'BASIS_NOT_APPROVED' }],
        [{ ...metric, availability: 'PARTIAL', value: '10.00', reason: null }],
        [{ ...metric, unit: 'QUANTITY', currency: null, quantityUnit: null }],
        [{ ...metric, unit: 'COUNT', currency: null, value: '1.5' }],
    ])('rejects invalid metric encoding %j', (input) => {
        expect(reportMetricSchema.safeParse(input).success).toBe(false);
    });

    it('requires consistent report metadata to match its date mode', () => {
        expect(reportMetadataSchema.safeParse(metadata).success).toBe(true);
        expect(
            reportMetadataSchema.safeParse({
                ...metadata,
                dateMode: 'AS_OF_DATE',
                asOfDate: null,
            }).success,
        ).toBe(false);
    });

    it('keeps collection pagination metadata and report metadata together', () => {
        expect(
            paginatedReportResponseSchema(reportMetricSchema).safeParse({
                data: [metric],
                meta: {
                    page: 1,
                    pageSize: 20,
                    totalItems: 1,
                    totalPages: 1,
                    report: metadata,
                },
            }).success,
        ).toBe(true);
    });
});
