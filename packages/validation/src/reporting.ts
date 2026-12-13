import {
    INVENTORY_UNITS,
    REPORT_DATE_MODES,
    REPORT_DATE_TIME_ZONE,
    REPORT_DIMENSIONS,
    REPORT_METRIC_AVAILABILITY,
    REPORT_METRIC_DATE_BASES,
    REPORT_METRIC_UNITS,
    REPORT_TIME_GRAINS,
    REPORT_UNAVAILABLE_REASONS,
} from '@ancastle/types';
import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';
import { resourceIdSchema } from './organization-farm.js';

const calendarDateSchema = z.iso.date();
const decimalStringSchema = z.string().regex(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/);
const jmdStringSchema = z.string().regex(/^-?(?:0|[1-9][0-9]*)\.[0-9]{2}$/);

function validateDateScope(
    value: { fromDate?: string; toDate?: string; asOfDate?: string },
    context: z.RefinementCtx,
): void {
    const hasFrom = value.fromDate !== undefined;
    const hasTo = value.toDate !== undefined;
    const hasAsOf = value.asOfDate !== undefined;

    if (hasFrom !== hasTo) {
        context.addIssue({
            code: 'custom',
            path: [hasFrom ? 'toDate' : 'fromDate'],
            message: 'Both fromDate and toDate are required for a reporting period',
        });
    }

    if (hasAsOf && (hasFrom || hasTo)) {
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
            return;
        }

        const from = Date.parse(`${value.fromDate}T00:00:00.000Z`);
        const to = Date.parse(`${value.toDate}T00:00:00.000Z`);
        const inclusiveDays = (to - from) / 86_400_000 + 1;
        if (inclusiveDays > 366) {
            context.addIssue({
                code: 'custom',
                path: ['toDate'],
                message: 'Reporting periods cannot exceed 366 inclusive calendar days',
            });
        }
    }
}

const reportingDateFields = {
    fromDate: calendarDateSchema.optional(),
    toDate: calendarDateSchema.optional(),
    asOfDate: calendarDateSchema.optional(),
};

const dimensionsSchema = z
    .array(z.enum(REPORT_DIMENSIONS))
    .max(4)
    .refine((dimensions) => new Set(dimensions).size === dimensions.length, {
        message: 'Report dimensions must be unique',
    })
    .optional();

export const reportingFilterSchema = z
    .object({
        ...reportingDateFields,
        farmId: resourceIdSchema.optional(),
        timeGrain: z.enum(REPORT_TIME_GRAINS).optional(),
        dimensions: dimensionsSchema,
        ...paginationQuerySchema.shape,
    })
    .strict()
    .superRefine(validateDateScope);

export type ReportingFilter = z.infer<typeof reportingFilterSchema>;

export const reportDateRangeSchema = z
    .object({
        fromDate: calendarDateSchema,
        toDate: calendarDateSchema,
    })
    .strict()
    .superRefine((range, context) =>
        validateDateScope(range, context),
    );

export const reportMetricSchema = z
    .object({
        key: z.string().regex(/^[a-z][a-z0-9_]{0,79}$/),
        label: z.string().trim().min(1).max(120),
        unit: z.enum(REPORT_METRIC_UNITS),
        currency: z.literal('JMD').nullable(),
        quantityUnit: z.union([z.enum(INVENTORY_UNITS), z.literal('BIRDS')]).nullable(),
        dateBasis: z.enum(REPORT_METRIC_DATE_BASES),
        availability: z.enum(REPORT_METRIC_AVAILABILITY),
        value: decimalStringSchema.nullable(),
        reason: z.enum(REPORT_UNAVAILABLE_REASONS).nullable(),
    })
    .strict()
    .superRefine((metric, context) => {
        if (metric.unit === 'JMD') {
            if (metric.currency !== 'JMD') {
                context.addIssue({
                    code: 'custom',
                    path: ['currency'],
                    message: 'JMD metrics must declare JMD currency',
                });
            }
            if (metric.value !== null && !jmdStringSchema.safeParse(metric.value).success) {
                context.addIssue({
                    code: 'custom',
                    path: ['value'],
                    message: 'JMD values must have exactly two decimal places',
                });
            }
        } else if (metric.currency !== null) {
            context.addIssue({
                code: 'custom',
                path: ['currency'],
                message: 'Only JMD metrics may declare a currency',
            });
        }

        if (metric.unit === 'QUANTITY') {
            if (metric.quantityUnit === null) {
                context.addIssue({
                    code: 'custom',
                    path: ['quantityUnit'],
                    message: 'Quantity metrics must declare their unit',
                });
            }
        } else if (metric.quantityUnit !== null) {
            context.addIssue({
                code: 'custom',
                path: ['quantityUnit'],
                message: 'Only quantity metrics may declare a quantity unit',
            });
        }

        if (metric.unit === 'COUNT' && metric.value !== null && !/^[0-9]+$/.test(metric.value)) {
            context.addIssue({
                code: 'custom',
                path: ['value'],
                message: 'Count values must be whole-number decimal strings',
            });
        }

        if (metric.availability === 'AVAILABLE') {
            if (metric.value === null || metric.reason !== null) {
                context.addIssue({
                    code: 'custom',
                    path: ['availability'],
                    message: 'Available metrics require a value and no reason',
                });
            }
        } else if (metric.availability === 'PARTIAL') {
            if (metric.value === null || metric.reason === null) {
                context.addIssue({
                    code: 'custom',
                    path: ['availability'],
                    message: 'Partial metrics require a value and an availability reason',
                });
            }
        } else if (metric.value !== null || metric.reason === null) {
            context.addIssue({
                code: 'custom',
                path: ['availability'],
                message: 'Unavailable metrics require a reason and a null value',
            });
        }
    });

export const reportMetadataSchema = z
    .object({
        generatedAt: z.iso.datetime({ offset: true }),
        timeZone: z.literal(REPORT_DATE_TIME_ZONE),
        dateMode: z.enum(REPORT_DATE_MODES),
        period: reportDateRangeSchema.nullable(),
        asOfDate: calendarDateSchema.nullable(),
        farmId: resourceIdSchema.nullable(),
        timeGrain: z.enum(REPORT_TIME_GRAINS).nullable(),
        dimensions: z.array(z.enum(REPORT_DIMENSIONS)).max(4),
        consistentSnapshot: z.literal(true),
    })
    .strict()
    .superRefine((metadata, context) => {
        const isPeriod = metadata.dateMode === 'PERIOD';
        const isAsOf = metadata.dateMode === 'AS_OF_DATE';
        if (isPeriod !== (metadata.period !== null)) {
            context.addIssue({
                code: 'custom',
                path: ['period'],
                message: 'Period metadata must match the selected date mode',
            });
        }
        if (isAsOf !== (metadata.asOfDate !== null)) {
            context.addIssue({
                code: 'custom',
                path: ['asOfDate'],
                message: 'As-of metadata must match the selected date mode',
            });
        }
        if (metadata.dateMode === 'CURRENT_STATE' && (metadata.period || metadata.asOfDate)) {
            context.addIssue({
                code: 'custom',
                path: ['dateMode'],
                message: 'Current-state metadata cannot include a period or as-of date',
            });
        }
    });

export const reportResponseSchema = <T extends z.ZodType>(reportSchema: T) =>
    z
        .object({
            data: z
                .object({
                    report: reportSchema,
                    metadata: reportMetadataSchema,
                })
                .strict(),
        })
        .strict();

export const paginatedReportResponseSchema = <T extends z.ZodType>(itemSchema: T) =>
    z
        .object({
            data: z.array(itemSchema),
            meta: z
                .object({
                    page: z.number().int().min(1).max(1_000_000),
                    pageSize: z.number().int().min(1).max(100),
                    totalItems: z.number().int().nonnegative(),
                    totalPages: z.number().int().nonnegative(),
                    report: reportMetadataSchema,
                })
                .strict(),
        })
        .strict();

export const reportMetricListSchema = z.array(reportMetricSchema);
