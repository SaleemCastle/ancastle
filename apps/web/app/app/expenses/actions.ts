'use server';

import { randomUUID } from 'node:crypto';
import {
    createExpenseSchema,
    expenseResponseSchema,
    expenseIdempotencyKeySchema,
    resourceIdSchema,
    updateDraftExpenseSchema,
    voidExpenseSchema,
    recordExpensePaymentSchema,
    reverseExpensePaymentSchema,
    type CreateExpenseInput,
} from '@ancastle/validation';
import { managementApi } from '@/lib/management/api';
import { formValue, runOrganizationMutation, validateForm } from '@/lib/management/mutation';
import type { ManagementActionState } from '@/lib/management/action-state';

function value(form: FormData, name: string): string {
    const input = formValue(form, name);
    return typeof input === 'string' ? input.trim() : '';
}

function key(form: FormData): string {
    return validateForm(expenseIdempotencyKeySchema, value(form, 'idempotencyKey') || randomUUID());
}

function expenseInput(form: FormData): CreateExpenseInput {
    const scope = value(form, 'scope');
    const attribution =
        scope === 'SHARED_UNALLOCATED' ? { scope } : { scope, farmId: value(form, 'farmId') };
    const reference = value(form, 'reference');
    const supplierId = form.getAll('supplierId').length === 0 ? '' : value(form, 'supplierId');
    return validateForm(createExpenseSchema, {
        categoryId: value(form, 'categoryId'),
        occurredOn: value(form, 'occurredOn'),
        amount: value(form, 'amount'),
        description: value(form, 'description'),
        ...(reference ? { reference } : {}),
        ...(supplierId ? { supplierId } : {}),
        attribution,
    });
}

export async function createExpenseAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'expense:manage', async (organization) => {
        const result = await managementApi(
            `organizations/${organization}/expenses`,
            expenseResponseSchema,
            {
                method: 'POST',
                headers: { 'Idempotency-Key': key(form) },
                body: JSON.stringify(expenseInput(form)),
            },
        );
        return { success: 'Expense draft created.', resourceId: result.data.id };
    });
}

export async function updateDraftExpenseAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'expense:manage', async (organization) => {
        const id = validateForm(resourceIdSchema, value(form, 'expenseId'));
        const input = validateForm(updateDraftExpenseSchema, {
            ...expenseInput(form),
            reference: value(form, 'reference') || null,
            supplierId: value(form, 'supplierId') || null,
        });
        await managementApi(
            `organizations/${organization}/expenses/${id}/draft`,
            expenseResponseSchema,
            {
                method: 'PATCH',
                headers: { 'Idempotency-Key': key(form) },
                body: JSON.stringify(input),
            },
        );
        return { success: 'Expense draft saved.', resourceId: id };
    });
}

async function expenseCommand(
    form: FormData,
    endpoint: (organization: string, id: string, form: FormData) => string,
    body: (form: FormData) => unknown,
    success: string,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'expense:manage', async (organization) => {
        const id = validateForm(resourceIdSchema, value(form, 'expenseId'));
        await managementApi(endpoint(organization, id, form), expenseResponseSchema, {
            method: 'POST',
            headers: { 'Idempotency-Key': key(form) },
            body: JSON.stringify(body(form)),
        });
        return { success, resourceId: id, refresh: true };
    });
}

export async function postExpenseAction(_previous: ManagementActionState, form: FormData) {
    return expenseCommand(
        form,
        (organization, id) => `organizations/${organization}/expenses/${id}/post`,
        () => ({}),
        'Expense posted.',
    );
}

export async function voidExpenseAction(_previous: ManagementActionState, form: FormData) {
    return expenseCommand(
        form,
        (organization, id) => `organizations/${organization}/expenses/${id}/void`,
        (source) => validateForm(voidExpenseSchema, { reason: value(source, 'reason') }),
        'Expense voided.',
    );
}

export async function recordExpensePaymentAction(_previous: ManagementActionState, form: FormData) {
    return expenseCommand(
        form,
        (organization, id) => `organizations/${organization}/expenses/${id}/payments`,
        (source) => {
            const evidenceReference = value(source, 'evidenceReference');
            return validateForm(recordExpensePaymentSchema, {
                amount: value(source, 'amount'),
                paymentDate: value(source, 'paymentDate'),
                method: value(source, 'method'),
                ...(evidenceReference ? { evidenceReference } : {}),
            });
        },
        'Payment recorded.',
    );
}

export async function reverseExpensePaymentAction(
    _previous: ManagementActionState,
    form: FormData,
) {
    return expenseCommand(
        form,
        (organization, expenseId, source) => {
            const eventId = validateForm(resourceIdSchema, value(source, 'eventId'));
            return `organizations/${organization}/expenses/${expenseId}/payment-events/${eventId}/reverse`;
        },
        (source) => validateForm(reverseExpensePaymentSchema, { reason: value(source, 'reason') }),
        'Payment reversal recorded.',
    );
}
