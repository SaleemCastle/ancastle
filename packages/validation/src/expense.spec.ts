import { describe, expect, it } from 'vitest';
import {
    archiveExpenseCategorySchema,
    createExpenseCategorySchema,
    createExpenseSchema,
    expenseAmountSchema,
    expenseCategorySchema,
    expenseCategoryQuerySchema,
    expenseCostSummaryQuerySchema,
    expenseCostSummaryResponseSchema,
    expenseFeedUsageProvenanceListResponseSchema,
    expenseFeedUsageProvenanceQuerySchema,
    expenseQuerySchema,
    expenseSchema,
    expenseRequestHeadersSchema,
    expenseFeedUsageProvenanceSchema,
    linkFeedUsageProvenanceSchema,
    postExpenseSchema,
    recordExpensePaymentSchema,
    reverseExpensePaymentSchema,
    updateDraftExpenseSchema,
    updateExpenseCategorySchema,
    voidExpenseSchema,
} from './expense.js';

const id = '00000000-0000-4000-8000-000000000001';
const farmId = '00000000-0000-4000-8000-000000000002';
const expenseInput = {
    categoryId: id,
    occurredOn: '2026-12-05',
    amount: '1234.50',
    description: 'Feed purchase',
    attribution: { scope: 'FARM', farmId },
};

describe('expense contracts', () => {
    it('accepts exact positive JMD cents through the DECIMAL(34,2) limit', () => {
        expect(expenseAmountSchema.parse(`${'9'.repeat(32)}.99`)).toBe(`${'9'.repeat(32)}.99`);
        expect(expenseAmountSchema.parse('0.01')).toBe('0.01');
    });

    it.each(['0.00', '1', '1.0', '1.000', '01.00', '-1.00', `${'9'.repeat(33)}.00`])(
        'rejects noncanonical or out-of-range JMD amount %s',
        (amount) => {
            expect(expenseAmountSchema.safeParse(amount).success).toBe(false);
        },
    );

    it('accepts farm or explicitly unallocated shared attribution', () => {
        expect(createExpenseSchema.parse(expenseInput).attribution).toEqual({
            scope: 'FARM',
            farmId,
        });
        expect(
            createExpenseSchema.parse({
                ...expenseInput,
                attribution: { scope: 'SHARED_UNALLOCATED' },
            }).attribution,
        ).toEqual({ scope: 'SHARED_UNALLOCATED' });
    });

    it.each([
        { organizationId: id },
        { createdByMembershipId: id },
        { status: 'POSTED' },
        { paymentStatus: 'PAID' },
        { paidAmount: '1234.50' },
        { total: '1234.50' },
    ])('rejects client supplied ownership or derived field %o', (extra) => {
        expect(createExpenseSchema.safeParse({ ...expenseInput, ...extra }).success).toBe(false);
    });

    it('accepts only typed receipt sources and rejects duplicates and generic table references', () => {
        const source = { type: 'INVENTORY_RECEIPT', inventoryMovementId: id };
        expect(
            createExpenseSchema.safeParse({ ...expenseInput, sourceReferences: [source] }).success,
        ).toBe(true);
        expect(
            createExpenseSchema.safeParse({
                ...expenseInput,
                sourceReferences: [source, source],
            }).success,
        ).toBe(false);
        expect(
            createExpenseSchema.safeParse({
                ...expenseInput,
                sourceReferences: [{ type: 'TABLE', table: 'customers', id }],
            }).success,
        ).toBe(false);
    });

    it('allows nonempty draft edits, but rejects lifecycle and computed fields', () => {
        expect(updateDraftExpenseSchema.safeParse({ amount: '25.00' }).success).toBe(true);
        expect(updateDraftExpenseSchema.safeParse({}).success).toBe(false);
        expect(updateDraftExpenseSchema.safeParse({ status: 'POSTED' }).success).toBe(false);
        expect(updateDraftExpenseSchema.safeParse({ paidAmount: '1.00' }).success).toBe(false);
    });

    it('keeps post and void commands strict and reasoned', () => {
        expect(postExpenseSchema.safeParse({}).success).toBe(true);
        expect(postExpenseSchema.safeParse({ status: 'POSTED' }).success).toBe(false);
        expect(voidExpenseSchema.safeParse({ reason: 'Duplicate entry' }).success).toBe(true);
        expect(voidExpenseSchema.safeParse({ reason: ' ' }).success).toBe(false);
        expect(
            voidExpenseSchema.safeParse({ reason: 'Duplicate', actorMembershipId: id }).success,
        ).toBe(false);
    });

    it('validates append-only expense payment commands without a client status or total', () => {
        const payment = {
            amount: '25.00',
            paymentDate: '2026-12-05',
            method: 'Cash',
            evidenceReference: 'Receipt 102',
        };
        expect(recordExpensePaymentSchema.parse(payment)).toEqual(payment);
        expect(recordExpensePaymentSchema.safeParse({ ...payment, status: 'PAID' }).success).toBe(
            false,
        );
        expect(
            recordExpensePaymentSchema.safeParse({ ...payment, paidAmount: '25.00' }).success,
        ).toBe(false);
        expect(reverseExpensePaymentSchema.safeParse({ reason: 'Duplicate payment' }).success).toBe(
            true,
        );
        expect(
            reverseExpensePaymentSchema.safeParse({ reason: 'Duplicate', amount: '25.00' }).success,
        ).toBe(false);
    });

    it('requires a UUID idempotency key as a normalized request header', () => {
        expect(expenseRequestHeadersSchema.parse({ 'idempotency-key': id })).toEqual({
            'idempotency-key': id,
        });
        expect(expenseRequestHeadersSchema.safeParse({}).success).toBe(false);
        expect(
            expenseRequestHeadersSchema.safeParse({
                'idempotency-key': id,
                organizationId: id,
            }).success,
        ).toBe(false);
    });

    it('validates category lifecycle inputs and paginated filters strictly', () => {
        expect(createExpenseCategorySchema.parse({ name: '  Veterinary  ' })).toEqual({
            name: 'Veterinary',
        });
        expect(updateExpenseCategorySchema.safeParse({}).success).toBe(false);
        expect(archiveExpenseCategorySchema.safeParse({}).success).toBe(true);
        expect(expenseCategoryQuerySchema.parse({ isActive: 'false' }).isActive).toBe(false);
        expect(expenseCategoryQuerySchema.safeParse({ organizationId: id }).success).toBe(false);

        expect(
            expenseCategorySchema.parse({
                id,
                name: 'Feed',
                isDefault: true,
                isActive: true,
                createdAt: '2026-12-05T12:00:00.000Z',
                updatedAt: '2026-12-05T12:00:00.000Z',
            }).isDefault,
        ).toBe(true);

        expect(
            expenseQuerySchema.safeParse({ occurredFrom: '2026-12-31', occurredTo: '2026-12-01' })
                .success,
        ).toBe(false);
        expect(
            expenseQuerySchema.safeParse({ farmId, attribution: 'SHARED_UNALLOCATED' }).success,
        ).toBe(false);
        expect(expenseQuerySchema.safeParse({ paymentStatus: 'OVERPAID' }).success).toBe(false);
        expect(expenseQuerySchema.safeParse({ total: '123.00' }).success).toBe(false);
    });

    it('validates read models with derived statuses and exact amounts', () => {
        const event = {
            id,
            type: 'POSTED',
            actorMembershipId: farmId,
            reason: null,
            createdAt: '2026-12-05T12:00:00.000Z',
        };
        const output = {
            id,
            categoryId: id,
            occurredOn: '2026-12-05',
            amount: '1234.50',
            currency: 'JMD',
            description: 'Feed purchase',
            reference: null,
            supplierId: null,
            attribution: { scope: 'SHARED_UNALLOCATED' },
            sourceReferences: [],
            status: 'POSTED',
            paymentStatus: 'UNPAID',
            events: [event],
            paymentEvents: [],
            recordedByMembershipId: farmId,
            createdAt: '2026-12-05T12:00:00.000Z',
            updatedAt: '2026-12-05T12:00:00.000Z',
        };
        expect(expenseSchema.parse(output)).toMatchObject({
            status: 'POSTED',
            paymentStatus: 'UNPAID',
        });
        expect(expenseSchema.safeParse({ ...output, amount: 1234.5 }).success).toBe(false);
        expect(expenseSchema.safeParse({ ...output, paidAmount: '0.00' }).success).toBe(false);
    });

    it('validates cost summary filters and exact grouped JMD amounts', () => {
        expect(
            expenseCostSummaryQuerySchema.safeParse({
                occurredFrom: '2026-12-31',
                occurredTo: '2026-12-01',
            }).success,
        ).toBe(false);
        expect(
            expenseCostSummaryQuerySchema.safeParse({ farmId, attribution: 'SHARED_UNALLOCATED' })
                .success,
        ).toBe(false);
        const response = {
            data: {
                currency: 'JMD',
                occurredFrom: '2026-12-01',
                occurredTo: null,
                totalPosted: '100000000000000000000000000000000.01',
                farmAttributedTotal: '75.01',
                sharedUnallocatedTotal: '25.00',
                byDate: [{ date: '2026-12-01', amount: '100.01' }],
                byCategory: [{ categoryId: id, categoryName: 'Feed', amount: '100.01' }],
                byFarm: [{ farmId, farmName: 'Farm One', amount: '75.01' }],
            },
        };
        expect(expenseCostSummaryResponseSchema.parse(response)).toEqual(response);
        expect(
            expenseCostSummaryResponseSchema.safeParse({
                ...response,
                data: { ...response.data, totalPosted: 100.01 },
            }).success,
        ).toBe(false);
    });

    it('keeps feed usage provenance quantity-only and validates receipt links strictly', () => {
        const linkInput = { inventoryMovementId: id, feedUsageId: farmId };
        expect(linkFeedUsageProvenanceSchema.parse(linkInput)).toEqual(linkInput);
        expect(
            linkFeedUsageProvenanceSchema.safeParse({ ...linkInput, amount: '1.00' }).success,
        ).toBe(false);

        const link = {
            classification: 'QUANTITY_PROVENANCE_ONLY',
            inventoryMovementId: id,
            feedUsageId: farmId,
            inventoryItemId: id,
            flockId: farmId,
            quantity: '2.500',
            unit: 'KG',
            occurredAt: '2026-12-06T12:00:00.000Z',
            isReversed: false,
            actorMembershipId: id,
            createdAt: '2026-12-06T12:01:00.000Z',
        };
        expect(expenseFeedUsageProvenanceSchema.parse(link)).toEqual(link);
        expect(
            expenseFeedUsageProvenanceSchema.safeParse({ ...link, amount: '125.25' }).success,
        ).toBe(false);
        expect(
            expenseFeedUsageProvenanceSchema.safeParse({ ...link, quantity: '2.5001' }).success,
        ).toBe(false);
        expect(expenseFeedUsageProvenanceQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
        expect(
            expenseFeedUsageProvenanceListResponseSchema.safeParse({
                data: [link],
                meta: { page: 1, pageSize: 20, totalItems: 1, totalPages: 1 },
            }).success,
        ).toBe(true);
    });
});
