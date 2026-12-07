import type { Metadata } from 'next';
import Link from 'next/link';
import { expenseResponseSchema } from '@ancastle/validation';
import {
    ExpenseForm,
    ExpenseLifecycleActions,
    ExpensePaymentForm,
    ReverseExpensePaymentForm,
} from '@/components/expenses/forms';
import { ManagementPage } from '@/components/management/page';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { expenseCategories, expenseSuppliers } from '@/lib/management/expense-choices';
import { formatJamaicaDate, formatJamaicaInstant, formatJmdAmount } from '@/lib/management/finance';
import { outstandingExpenseAmount } from '@/lib/management/expense-values';

export const metadata: Metadata = { title: 'Expense details | Ancastle Farms' };

async function loadExpense(organization: string, id: string) {
    return managementApi(`organizations/${organization}/expenses/${id}`, expenseResponseSchema);
}

export default function ExpenseDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ expenseId: string }>;
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/expenses"
            title="Expense details"
            render={async (context) => {
                const current = context.current!;
                if (!current.permissions.includes('expense:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const { expenseId } = await params;
                const [response, categories, suppliers] = await Promise.all([
                    loadExpense(current.organization.id, expenseId),
                    expenseCategories(current.organization.id),
                    current.permissions.includes('supplier:read')
                        ? expenseSuppliers(current.organization.id)
                        : Promise.resolve([]),
                ]);
                const expense = response.data;
                const canManage = current.permissions.includes('expense:manage');
                const category = categories.find((item) => item.id === expense.categoryId);
                const supplier = suppliers.find((item) => item.id === expense.supplierId);
                const remainingAmount = outstandingExpenseAmount(
                    expense.amount,
                    expense.paymentEvents,
                );
                const reversed = new Set(
                    expense.paymentEvents
                        .filter((event) => event.type === 'REVERSED')
                        .map((event) => event.reversesEventId),
                );
                const farms = current.farms;
                const farmId =
                    expense.attribution.scope === 'FARM' ? expense.attribution.farmId : undefined;
                const attributionLabel = farmId
                    ? (farms.find((farm) => farm.id === farmId)?.name ?? 'Farm')
                    : 'Shared · unallocated';
                return (
                    <div className="space-y-6">
                        <Link
                            prefetch={false}
                            className="text-sm underline"
                            href={applicationHref('/app/expenses', current.organization.id)}
                        >
                            ← Expenses
                        </Link>
                        <header className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <p className="text-sm text-muted-foreground">
                                    {category?.name ?? 'Expense'}
                                </p>
                                <h1 className="mt-1 text-2xl font-semibold">
                                    {expense.description}
                                </h1>
                                <p className="mt-2 text-sm text-muted-foreground">
                                    {formatJamaicaDate(expense.occurredOn.slice(0, 10))} ·{' '}
                                    {attributionLabel}
                                </p>
                            </div>
                            <div className="rounded-xl border bg-card px-4 py-3 text-right">
                                <p className="text-xs text-muted-foreground">Amount (JMD)</p>
                                <p className="text-xl font-semibold tabular-nums">
                                    {formatJmdAmount(expense.amount)}
                                </p>
                                <p className="mt-1 text-xs">
                                    {expense.status.replaceAll('_', ' ')} ·{' '}
                                    {expense.paymentStatus.replaceAll('_', ' ')}
                                </p>
                            </div>
                        </header>
                        <section className="grid gap-4 rounded-2xl border bg-card p-5 sm:grid-cols-2">
                            <div>
                                <p className="text-xs uppercase text-muted-foreground">Category</p>
                                <p className="mt-1">{category?.name ?? expense.categoryId}</p>
                            </div>
                            <div>
                                <p className="text-xs uppercase text-muted-foreground">Supplier</p>
                                <p className="mt-1">{supplier?.name ?? 'Not recorded'}</p>
                            </div>
                            <div>
                                <p className="text-xs uppercase text-muted-foreground">Reference</p>
                                <p className="mt-1">{expense.reference ?? 'Not recorded'}</p>
                            </div>
                            <div>
                                <p className="text-xs uppercase text-muted-foreground">
                                    Unpaid balance
                                </p>
                                <p className="mt-1 tabular-nums">
                                    {formatJmdAmount(remainingAmount)}
                                </p>
                            </div>
                        </section>
                        {expense.sourceReferences.length > 0 && (
                            <section className="space-y-2 rounded-2xl border bg-card p-5">
                                <h2 className="font-semibold">Purchase receipt references</h2>
                                <p className="text-sm text-muted-foreground">
                                    These source receipts are already associated with this expense;
                                    consumption does not create a second cost.
                                </p>
                                <ul className="list-inside list-disc break-all text-sm">
                                    {expense.sourceReferences.map((source) => (
                                        <li key={source.inventoryMovementId}>
                                            {source.inventoryMovementId}
                                        </li>
                                    ))}
                                </ul>
                            </section>
                        )}
                        {canManage && expense.status === 'DRAFT' && (
                            <section className="space-y-3">
                                <h2 className="text-lg font-semibold">Edit draft</h2>
                                <ExpenseForm
                                    organization={current.organization.id}
                                    categories={categories}
                                    farms={current.farms}
                                    suppliers={suppliers}
                                    expense={expense}
                                />
                            </section>
                        )}
                        <section className="grid gap-4 lg:grid-cols-2">
                            {canManage && (
                                <ExpenseLifecycleActions
                                    organization={current.organization.id}
                                    expense={expense}
                                />
                            )}
                            {canManage && (
                                <ExpensePaymentForm
                                    organization={current.organization.id}
                                    expense={expense}
                                />
                            )}
                        </section>
                        <section className="space-y-3 rounded-2xl border bg-card p-5">
                            <h2 className="text-lg font-semibold">Payment history</h2>
                            {expense.paymentEvents.length === 0 ? (
                                <p className="text-sm text-muted-foreground">
                                    No payment events recorded.
                                </p>
                            ) : (
                                <ol className="divide-y">
                                    {expense.paymentEvents.map((event) => (
                                        <li key={event.id} className="py-3">
                                            {event.type === 'RECORDED' ? (
                                                <div className="flex flex-wrap items-start justify-between gap-4">
                                                    <div>
                                                        <p className="font-medium">
                                                            {formatJmdAmount(event.amount)} ·{' '}
                                                            {event.method}
                                                        </p>
                                                        <p className="text-sm text-muted-foreground">
                                                            {formatJamaicaDate(event.paymentDate)}
                                                            {event.evidenceReference
                                                                ? ` · ${event.evidenceReference}`
                                                                : ''}{' '}
                                                            · Recorded{' '}
                                                            {formatJamaicaInstant(event.createdAt)}
                                                        </p>
                                                        {canManage &&
                                                            expense.status === 'POSTED' &&
                                                            !reversed.has(event.id) && (
                                                                <ReverseExpensePaymentForm
                                                                    organization={
                                                                        current.organization.id
                                                                    }
                                                                    expenseId={expense.id}
                                                                    eventId={event.id}
                                                                />
                                                            )}
                                                    </div>
                                                    <span className="text-sm">
                                                        {reversed.has(event.id)
                                                            ? 'Reversed'
                                                            : 'Recorded'}
                                                    </span>
                                                </div>
                                            ) : (
                                                <div>
                                                    <p className="font-medium">Payment reversal</p>
                                                    <p className="text-sm text-muted-foreground">
                                                        Reason: {event.reason} ·{' '}
                                                        {formatJamaicaInstant(event.createdAt)}
                                                    </p>
                                                </div>
                                            )}
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </section>
                        <section className="space-y-3 rounded-2xl border bg-card p-5">
                            <h2 className="text-lg font-semibold">Expense history</h2>
                            <ol className="divide-y">
                                {expense.events.map((event) => (
                                    <li key={event.id} className="py-3">
                                        <p className="font-medium">
                                            {event.type === 'POSTED'
                                                ? 'Expense posted'
                                                : 'Expense voided'}
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            {formatJamaicaInstant(event.createdAt)}
                                            {event.reason ? ` · ${event.reason}` : ''}
                                        </p>
                                    </li>
                                ))}
                            </ol>
                        </section>
                    </div>
                );
            }}
        />
    );
}
