import {
    EXPENSE_PAYMENT_STATUSES,
    EXPENSE_STATUSES,
    INVENTORY_UNITS,
    type Expense,
    type ExpenseAttribution,
    type ExpenseCategory,
    type ExpenseCostSummaryResponse,
    type ExpenseFeedUsageProvenance,
    type ExpenseFeedUsageProvenanceListResponse,
    type ExpenseLifecycleEvent,
    type ExpensePaymentEvent,
    type ExpenseSourceReference,
} from '@ancastle/types';
import { z } from 'zod';
import { resourceIdSchema } from './organization-farm.js';
import {
    activeStatusQuerySchema,
    paginationMetaSchema,
    paginationQuerySchema,
} from './pagination.js';

const id = resourceIdSchema;
const categoryName = z.string().trim().min(1).max(120);
const instant = z.iso.datetime({ offset: true });
const occurredOn = z.iso.date().refine((value) => value >= '0001-01-01', 'Invalid year');
const description = z.string().trim().min(1).max(2000);
const reference = z.string().trim().min(1).max(200);

/** Exact JMD DECIMAL(34,2) wire value: no numeric coercion or rounding. */
export const expenseAmountSchema = z
    .string()
    .max(35)
    .regex(/^(?:0|[1-9]\d{0,31})\.\d{2}$/)
    .refine((value) => value !== '0.00', 'Amount must be positive');

export const expenseStatusSchema = z.enum(EXPENSE_STATUSES);
export const expensePaymentStatusSchema = z.enum(EXPENSE_PAYMENT_STATUSES);

export const expenseAttributionSchema = z.discriminatedUnion('scope', [
    z.object({ scope: z.literal('FARM'), farmId: id }).strict(),
    z.object({ scope: z.literal('SHARED_UNALLOCATED') }).strict(),
]) satisfies z.ZodType<ExpenseAttribution>;

export const expenseSourceReferenceSchema = z
    .object({ type: z.literal('INVENTORY_RECEIPT'), inventoryMovementId: id })
    .strict() satisfies z.ZodType<ExpenseSourceReference>;

const sourceReferencesSchema = z
    .array(expenseSourceReferenceSchema)
    .max(100)
    .superRefine((sources, context) => {
        const ids = sources.map((source) => source.inventoryMovementId.toLowerCase());
        if (new Set(ids).size !== ids.length) {
            context.addIssue({
                code: 'custom',
                message: 'Inventory receipt references must be unique',
            });
        }
    });

export const createExpenseCategorySchema = z.object({ name: categoryName }).strict();
export const updateExpenseCategorySchema = z
    .object({ name: categoryName.optional() })
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'Provide at least one field');
/** Archiving preserves category references on existing expenses. */
export const archiveExpenseCategorySchema = z.object({}).strict();
export const expenseIdempotencyKeySchema = z.uuid();
/** Validate the normalized idempotency header, not the raw HTTP header bag. */
export const expenseRequestHeadersSchema = z
    .object({ 'idempotency-key': expenseIdempotencyKeySchema })
    .strict();

export const expenseCategoryQuerySchema = paginationQuerySchema
    .extend({
        search: z.string().trim().min(1).max(120).optional(),
        isActive: activeStatusQuerySchema.optional(),
    })
    .strict();

const expenseFields = {
    categoryId: id,
    occurredOn,
    amount: expenseAmountSchema,
    description,
    reference: reference.optional(),
    supplierId: id.optional(),
    attribution: expenseAttributionSchema,
    sourceReferences: sourceReferencesSchema.optional(),
};

/** farmId is an access-checked selector; organization and actor ownership are server assigned. */
export const createExpenseSchema = z.object(expenseFields).strict();
export const updateDraftExpenseSchema = z
    .object({
        categoryId: id.optional(),
        occurredOn: occurredOn.optional(),
        amount: expenseAmountSchema.optional(),
        description: description.optional(),
        reference: reference.nullable().optional(),
        supplierId: id.nullable().optional(),
        attribution: expenseAttributionSchema.optional(),
        sourceReferences: sourceReferencesSchema.optional(),
    })
    .strict()
    .refine((value) => Object.keys(value).length > 0, 'Provide at least one field');

/** Posting is a state transition; status, actor, totals, and ownership are server derived. */
export const postExpenseSchema = z.object({}).strict();
export const voidExpenseSchema = z.object({ reason: z.string().trim().min(1).max(500) }).strict();

/** Methods remain descriptive until M7 defines a controlled payment-method catalog. */
export const recordExpensePaymentSchema = z
    .object({
        amount: expenseAmountSchema,
        paymentDate: occurredOn,
        method: z.string().trim().min(1).max(80),
        evidenceReference: reference.nullable().optional(),
    })
    .strict();
export const reverseExpensePaymentSchema = z
    .object({ reason: z.string().trim().min(1).max(500) })
    .strict();

export const linkFeedUsageProvenanceSchema = z
    .object({ inventoryMovementId: id, feedUsageId: id })
    .strict();

export const expenseFeedUsageProvenanceSchema = z
    .object({
        classification: z.literal('QUANTITY_PROVENANCE_ONLY'),
        inventoryMovementId: id,
        feedUsageId: id,
        inventoryItemId: id,
        flockId: id,
        quantity: z.string().regex(/^(?:0|[1-9]\d{0,14})\.\d{3}$/),
        unit: z.enum(INVENTORY_UNITS),
        occurredAt: instant,
        isReversed: z.boolean(),
        actorMembershipId: id,
        createdAt: instant,
    })
    .strict() satisfies z.ZodType<ExpenseFeedUsageProvenance>;

export const expenseFeedUsageProvenanceQuerySchema = paginationQuerySchema.strict();
export const expenseFeedUsageProvenanceResponseSchema = z
    .object({ data: expenseFeedUsageProvenanceSchema })
    .strict();
export const expenseFeedUsageProvenanceListResponseSchema = z
    .object({ data: z.array(expenseFeedUsageProvenanceSchema), meta: paginationMetaSchema })
    .strict() satisfies z.ZodType<ExpenseFeedUsageProvenanceListResponse>;

export const expenseQuerySchema = paginationQuerySchema
    .extend({
        categoryId: id.optional(),
        farmId: id.optional(),
        attribution: z.enum(['FARM', 'SHARED_UNALLOCATED']).optional(),
        status: expenseStatusSchema.optional(),
        paymentStatus: expensePaymentStatusSchema.optional(),
        occurredFrom: occurredOn.optional(),
        occurredTo: occurredOn.optional(),
        search: z.string().trim().min(1).max(120).optional(),
        sortBy: z.enum(['occurredOn', 'amount', 'createdAt']).optional(),
        sortDirection: z.enum(['asc', 'desc']).optional(),
    })
    .strict()
    .superRefine((value, context) => {
        if (value.occurredFrom && value.occurredTo && value.occurredFrom > value.occurredTo) {
            context.addIssue({
                code: 'custom',
                path: ['occurredFrom'],
                message: 'Occurred date range is invalid',
            });
        }
        if (value.farmId && value.attribution === 'SHARED_UNALLOCATED') {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'Farm and shared-unallocated filters cannot be combined',
            });
        }
    });

export const expenseCostSummaryQuerySchema = z
    .object({
        categoryId: id.optional(),
        farmId: id.optional(),
        attribution: z.enum(['FARM', 'SHARED_UNALLOCATED']).optional(),
        occurredFrom: occurredOn.optional(),
        occurredTo: occurredOn.optional(),
    })
    .strict()
    .superRefine((value, context) => {
        if (value.occurredFrom && value.occurredTo && value.occurredFrom > value.occurredTo) {
            context.addIssue({
                code: 'custom',
                path: ['occurredFrom'],
                message: 'Occurred date range is invalid',
            });
        }
        if (value.farmId && value.attribution === 'SHARED_UNALLOCATED') {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'Farm and shared-unallocated filters cannot be combined',
            });
        }
    });

const aggregateMoney = z.string().regex(/^(?:0|[1-9]\d*)\.\d{2}$/);
export const expenseCostSummaryResponseSchema = z
    .object({
        data: z
            .object({
                currency: z.literal('JMD'),
                occurredFrom: occurredOn.nullable(),
                occurredTo: occurredOn.nullable(),
                totalPosted: aggregateMoney,
                farmAttributedTotal: aggregateMoney,
                sharedUnallocatedTotal: aggregateMoney,
                byDate: z.array(z.object({ date: occurredOn, amount: aggregateMoney }).strict()),
                byCategory: z.array(
                    z
                        .object({
                            categoryId: id,
                            categoryName: categoryName,
                            amount: aggregateMoney,
                        })
                        .strict(),
                ),
                byFarm: z.array(
                    z
                        .object({ farmId: id, farmName: z.string().min(1), amount: aggregateMoney })
                        .strict(),
                ),
            })
            .strict(),
    })
    .strict() satisfies z.ZodType<ExpenseCostSummaryResponse>;

export const expenseCategorySchema = z
    .object({
        id,
        name: categoryName,
        isDefault: z.boolean(),
        isActive: z.boolean(),
        createdAt: instant,
        updatedAt: instant,
    })
    .strict() satisfies z.ZodType<ExpenseCategory>;

export const expenseLifecycleEventSchema = z
    .object({
        id,
        type: z.enum(['POSTED', 'VOIDED']),
        actorMembershipId: id,
        reason: z.string().nullable(),
        createdAt: instant,
    })
    .strict() satisfies z.ZodType<ExpenseLifecycleEvent>;

export const expensePaymentEventSchema = z.discriminatedUnion('type', [
    z
        .object({
            id,
            type: z.literal('RECORDED'),
            amount: expenseAmountSchema,
            paymentDate: occurredOn,
            method: z.string().trim().min(1).max(80),
            evidenceReference: reference.nullable(),
            actorMembershipId: id,
            createdAt: instant,
        })
        .strict(),
    z
        .object({
            id,
            type: z.literal('REVERSED'),
            reversesEventId: id,
            reason: z.string().trim().min(1).max(500),
            actorMembershipId: id,
            createdAt: instant,
        })
        .strict(),
]) satisfies z.ZodType<ExpensePaymentEvent>;

export const expenseSchema = z
    .object({
        id,
        categoryId: id,
        occurredOn,
        amount: expenseAmountSchema,
        currency: z.literal('JMD'),
        description,
        reference: reference.nullable(),
        supplierId: id.nullable(),
        attribution: expenseAttributionSchema,
        sourceReferences: sourceReferencesSchema,
        status: expenseStatusSchema,
        paymentStatus: expensePaymentStatusSchema,
        events: z.array(expenseLifecycleEventSchema),
        paymentEvents: z.array(expensePaymentEventSchema),
        recordedByMembershipId: id,
        createdAt: instant,
        updatedAt: instant,
    })
    .strict() satisfies z.ZodType<Expense>;

export const expenseCategoryResponseSchema = z.object({ data: expenseCategorySchema }).strict();
export const expenseCategoryListResponseSchema = z
    .object({ data: z.array(expenseCategorySchema), meta: paginationMetaSchema })
    .strict();
export const expenseResponseSchema = z.object({ data: expenseSchema }).strict();
export const expenseListResponseSchema = z
    .object({ data: z.array(expenseSchema), meta: paginationMetaSchema })
    .strict();

export type CreateExpenseCategoryInput = z.infer<typeof createExpenseCategorySchema>;
export type UpdateExpenseCategoryInput = z.infer<typeof updateExpenseCategorySchema>;
export type ExpenseCategoryQuery = z.infer<typeof expenseCategoryQuerySchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type UpdateDraftExpenseInput = z.infer<typeof updateDraftExpenseSchema>;
export type VoidExpenseInput = z.infer<typeof voidExpenseSchema>;
export type RecordExpensePaymentInput = z.infer<typeof recordExpensePaymentSchema>;
export type ReverseExpensePaymentInput = z.infer<typeof reverseExpensePaymentSchema>;
export type LinkFeedUsageProvenanceInput = z.infer<typeof linkFeedUsageProvenanceSchema>;
export type ExpenseFeedUsageProvenanceQuery = z.infer<typeof expenseFeedUsageProvenanceQuerySchema>;
export type ExpenseRequestHeaders = z.infer<typeof expenseRequestHeadersSchema>;
export type ExpenseQuery = z.infer<typeof expenseQuerySchema>;
export type ExpenseCostSummaryQuery = z.infer<typeof expenseCostSummaryQuerySchema>;
