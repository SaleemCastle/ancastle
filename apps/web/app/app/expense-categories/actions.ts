'use server';

import { randomUUID } from 'node:crypto';
import {
    archiveExpenseCategorySchema,
    createExpenseCategorySchema,
    expenseCategoryResponseSchema,
    expenseIdempotencyKeySchema,
    resourceIdSchema,
    updateExpenseCategorySchema,
} from '@ancastle/validation';
import { managementApi } from '@/lib/management/api';
import { formValue, runOrganizationMutation, validateForm } from '@/lib/management/mutation';
import type { ManagementActionState } from '@/lib/management/action-state';

function value(form: FormData, name: string): string {
    const input = formValue(form, name);
    return typeof input === 'string' ? input.trim() : '';
}

function commandKey(form: FormData) {
    return validateForm(expenseIdempotencyKeySchema, value(form, 'idempotencyKey') || randomUUID());
}

export async function createExpenseCategoryAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'expense-category:manage', async (organization) => {
        const input = validateForm(createExpenseCategorySchema, { name: value(form, 'name') });
        const result = await managementApi(
            `organizations/${organization}/expense-categories`,
            expenseCategoryResponseSchema,
            {
                method: 'POST',
                headers: { 'Idempotency-Key': commandKey(form) },
                body: JSON.stringify(input),
            },
        );
        return { success: 'Expense category created.', resourceId: result.data.id };
    });
}

export async function updateExpenseCategoryAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'expense-category:manage', async (organization) => {
        const id = validateForm(resourceIdSchema, value(form, 'categoryId'));
        const input = validateForm(updateExpenseCategorySchema, { name: value(form, 'name') });
        await managementApi(
            `organizations/${organization}/expense-categories/${id}`,
            expenseCategoryResponseSchema,
            {
                method: 'PATCH',
                headers: { 'Idempotency-Key': commandKey(form) },
                body: JSON.stringify(input),
            },
        );
        return { success: 'Expense category saved.', resourceId: id };
    });
}

export async function archiveExpenseCategoryAction(
    _previous: ManagementActionState,
    form: FormData,
): Promise<ManagementActionState> {
    return runOrganizationMutation(form, 'expense-category:manage', async (organization) => {
        const id = validateForm(resourceIdSchema, value(form, 'categoryId'));
        const input = validateForm(archiveExpenseCategorySchema, {});
        await managementApi(
            `organizations/${organization}/expense-categories/${id}/archive`,
            expenseCategoryResponseSchema,
            {
                method: 'POST',
                headers: { 'Idempotency-Key': commandKey(form) },
                body: JSON.stringify(input),
            },
        );
        return { success: 'Expense category archived.', resourceId: id, refresh: true };
    });
}
