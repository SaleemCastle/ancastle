import 'server-only';
import { expenseCategoryListResponseSchema } from '@ancastle/validation';
import type { ExpenseCategory, Supplier } from '@ancastle/types';
import { supplierListResponseSchema, managementApi } from './api';
import { AuthUnavailableError } from '../auth/errors';

export async function expenseCategories(organization: string, isActive?: boolean) {
    const categories: ExpenseCategory[] = [];
    for (let page = 1; page <= 1000; page++) {
        const query = new URLSearchParams({ page: String(page), pageSize: '100' });
        if (isActive !== undefined) query.set('isActive', String(isActive));
        const result = await managementApi(
            `organizations/${organization}/expense-categories?${query}`,
            expenseCategoryListResponseSchema,
        );
        if (result.meta.page !== page) throw new AuthUnavailableError();
        categories.push(...result.data);
        if (page >= result.meta.totalPages) return categories;
    }
    throw new AuthUnavailableError();
}

export async function expenseSuppliers(organization: string) {
    const suppliers: Supplier[] = [];
    for (let page = 1; page <= 1000; page++) {
        const query = new URLSearchParams({ page: String(page), pageSize: '100' });
        const result = await managementApi(
            `organizations/${organization}/suppliers?${query}`,
            supplierListResponseSchema,
        );
        if (result.meta.page !== page) throw new AuthUnavailableError();
        suppliers.push(...result.data);
        if (page >= result.meta.totalPages) return suppliers;
    }
    throw new AuthUnavailableError();
}
