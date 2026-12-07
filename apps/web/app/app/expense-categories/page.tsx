import type { Metadata } from 'next';
import Link from 'next/link';
import { ExpenseCategoryCreateForm, ExpenseCategoryRow } from '@/components/expenses/forms';
import { ManagementPage } from '@/components/management/page';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { ManagementApiError } from '@/lib/management/api';
import { expenseCategories } from '@/lib/management/expense-choices';

export const metadata: Metadata = { title: 'Expense categories | Ancastle Farms' };

export default function ExpenseCategoriesPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/expenses"
            title="Expense categories"
            render={async (context) => {
                const current = context.current!;
                if (!current.permissions.includes('expense-category:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const categories = await expenseCategories(current.organization.id);
                const canManage = current.permissions.includes('expense-category:manage');
                return (
                    <div className="space-y-6">
                        <div className="flex flex-wrap items-end justify-between gap-3">
                            <div>
                                <h1 className="text-2xl font-semibold">Expense categories</h1>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Archived categories remain on historical expenses.
                                </p>
                            </div>
                            <Link
                                prefetch={false}
                                className="text-sm underline"
                                href={applicationHref('/app/expenses', current.organization.id)}
                            >
                                Back to expenses
                            </Link>
                        </div>
                        {canManage && (
                            <ExpenseCategoryCreateForm organization={current.organization.id} />
                        )}
                        <div className="overflow-x-auto rounded-2xl border bg-card">
                            <table className="w-full text-left text-sm">
                                <caption className="sr-only">Expense categories</caption>
                                <thead className="bg-muted/50">
                                    <tr>
                                        <th scope="col" className="p-3">
                                            Name
                                        </th>
                                        <th scope="col" className="p-3">
                                            Type
                                        </th>
                                        <th scope="col" className="p-3">
                                            Status
                                        </th>
                                        <th scope="col" className="p-3">
                                            Actions
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {categories.map((category) =>
                                        canManage ? (
                                            <ExpenseCategoryRow
                                                key={category.id}
                                                organization={current.organization.id}
                                                category={category}
                                            />
                                        ) : (
                                            <tr key={category.id} className="border-t">
                                                <td className="p-3">{category.name}</td>
                                                <td className="p-3">
                                                    {category.isDefault ? 'Default' : 'Custom'}
                                                </td>
                                                <td className="p-3">
                                                    {category.isActive ? 'Active' : 'Archived'}
                                                </td>
                                                <td className="p-3">—</td>
                                            </tr>
                                        ),
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                );
            }}
        />
    );
}
