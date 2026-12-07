import type { Metadata } from 'next';
import Link from 'next/link';
import { ExpenseForm } from '@/components/expenses/forms';
import { ManagementPage } from '@/components/management/page';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { ManagementApiError } from '@/lib/management/api';
import { expenseCategories, expenseSuppliers } from '@/lib/management/expense-choices';

export const metadata: Metadata = { title: 'Record expense | Ancastle Farms' };

export default function NewExpensePage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/expenses"
            title="Record expense"
            render={async (context) => {
                const current = context.current!;
                if (!current.permissions.includes('expense:manage'))
                    throw new ManagementApiError('FORBIDDEN');
                const [categories, suppliers] = await Promise.all([
                    expenseCategories(current.organization.id, true),
                    current.permissions.includes('supplier:read')
                        ? expenseSuppliers(current.organization.id)
                        : Promise.resolve([]),
                ]);
                if (categories.length === 0)
                    throw new ManagementApiError('EXPENSE_CATEGORY_NOT_FOUND');
                return (
                    <div className="space-y-5">
                        <div>
                            <h1 className="text-2xl font-semibold">Record an expense</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Create a draft first. Posting recognizes the JMD cost once at
                                purchase.
                            </p>
                        </div>
                        <ExpenseForm
                            organization={current.organization.id}
                            categories={categories}
                            farms={current.farms}
                            suppliers={suppliers}
                        />
                        {current.permissions.includes('expense-category:manage') && (
                            <p className="text-sm">
                                Need a category?{' '}
                                <Link
                                    className="underline"
                                    prefetch={false}
                                    href={applicationHref(
                                        '/app/expense-categories',
                                        current.organization.id,
                                    )}
                                >
                                    Manage categories
                                </Link>
                                .
                            </p>
                        )}
                    </div>
                );
            }}
        />
    );
}
