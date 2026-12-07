import type { Metadata } from 'next';
import Link from 'next/link';
import { expenseQuerySchema, expenseListResponseSchema } from '@ancastle/validation';
import type { ExpenseCategory } from '@ancastle/types';
import { ManagementPage } from '@/components/management/page';
import { MasterDataList, type MasterDataColumn } from '@/components/management/master-data-list';
import { Button } from '@/components/ui/button';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { expenseCategories } from '@/lib/management/expense-choices';
import { formatJamaicaDate, formatJmdAmount } from '@/lib/management/finance';

export const metadata: Metadata = { title: 'Expenses | Ancastle Farms' };

function scalar(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : undefined;
}

export default function ExpensesPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/expenses"
            title="Expenses"
            render={async (context, search) => {
                const current = context.current!;
                if (!current.permissions.includes('expense:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const attribution = scalar(search.attribution);
                const parsed = expenseQuerySchema.safeParse({
                    page: scalar(search.page),
                    pageSize: scalar(search.pageSize),
                    search: scalar(search.search),
                    categoryId: scalar(search.categoryId),
                    farmId:
                        attribution === 'SHARED_UNALLOCATED' ? undefined : scalar(search.farmId),
                    attribution,
                    status: scalar(search.status),
                    paymentStatus: scalar(search.paymentStatus),
                    occurredFrom: scalar(search.occurredFrom),
                    occurredTo: scalar(search.occurredTo),
                });
                if (!parsed.success) throw new ManagementApiError('VALIDATION_ERROR');
                const query = new URLSearchParams({
                    page: String(parsed.data.page),
                    pageSize: String(parsed.data.pageSize),
                });
                for (const [key, value] of Object.entries(parsed.data)) {
                    if (key !== 'page' && key !== 'pageSize' && value !== undefined)
                        query.set(key, String(value));
                }
                const [result, categories] = await Promise.all([
                    managementApi(
                        `organizations/${current.organization.id}/expenses?${query}`,
                        expenseListResponseSchema,
                    ),
                    expenseCategories(current.organization.id),
                ]);
                const categoryNames = new Map<string, ExpenseCategory['name']>(
                    categories.map((item) => [item.id, item.name]),
                );
                const farmNames = new Map(current.farms.map((farm) => [farm.id, farm.name]));
                const columns: MasterDataColumn<(typeof result.data)[number]>[] = [
                    {
                        key: 'date',
                        header: 'Date',
                        render: (expense) => formatJamaicaDate(expense.occurredOn.slice(0, 10)),
                    },
                    {
                        key: 'expense',
                        header: 'Expense',
                        render: (expense) => (
                            <Link
                                prefetch={false}
                                className="font-medium underline"
                                href={applicationHref(
                                    `/app/expenses/${expense.id}`,
                                    current.organization.id,
                                )}
                            >
                                {expense.description}
                            </Link>
                        ),
                    },
                    {
                        key: 'category',
                        header: 'Category',
                        render: (expense) => categoryNames.get(expense.categoryId) ?? 'Unavailable',
                    },
                    {
                        key: 'farm',
                        header: 'Attribution',
                        render: (expense) =>
                            expense.attribution.scope === 'FARM'
                                ? (farmNames.get(expense.attribution.farmId) ?? 'Farm')
                                : 'Shared · unallocated',
                    },
                    {
                        key: 'amount',
                        header: 'Amount',
                        render: (expense) => (
                            <span className="font-medium tabular-nums">
                                {formatJmdAmount(expense.amount)}
                            </span>
                        ),
                    },
                    {
                        key: 'status',
                        header: 'Expense',
                        render: (expense) => expense.status.replaceAll('_', ' '),
                    },
                    {
                        key: 'payment',
                        header: 'Payment',
                        render: (expense) => expense.paymentStatus.replaceAll('_', ' '),
                    },
                ];
                const hrefForPage = (page: number) => {
                    const next = new URLSearchParams(query);
                    next.set('page', String(page));
                    return applicationHref('/app/expenses', current.organization.id) + '&' + next;
                };
                const canManage = current.permissions.includes('expense:manage');
                const hasFilters = Boolean(
                    parsed.data.categoryId ||
                    parsed.data.farmId ||
                    parsed.data.attribution ||
                    parsed.data.status ||
                    parsed.data.paymentStatus ||
                    parsed.data.occurredFrom ||
                    parsed.data.occurredTo,
                );
                return (
                    <div className="space-y-5">
                        <MasterDataList
                            title="Expenses"
                            description="Record operating costs once at purchase. Shared costs remain unallocated."
                            caption="Expenses with amount, farm attribution, and lifecycle and payment status."
                            items={result.data}
                            getRowKey={(expense) => expense.id}
                            columns={columns}
                            primaryAction={
                                canManage
                                    ? {
                                          label: 'Record expense',
                                          href: applicationHref(
                                              '/app/expenses/new',
                                              current.organization.id,
                                          ),
                                      }
                                    : undefined
                            }
                            search={{
                                action: '/app/expenses',
                                organization: current.organization.id,
                                defaultValue: parsed.data.search,
                                placeholder: 'Search descriptions and references…',
                                pageSize: parsed.data.pageSize,
                                hiddenFields: {
                                    categoryId: parsed.data.categoryId,
                                    farmId: parsed.data.farmId,
                                    attribution: parsed.data.attribution,
                                    status: parsed.data.status,
                                    paymentStatus: parsed.data.paymentStatus,
                                    occurredFrom: parsed.data.occurredFrom,
                                    occurredTo: parsed.data.occurredTo,
                                },
                            }}
                            filters={
                                <form
                                    action="/app/expenses"
                                    className="flex flex-wrap items-end gap-3"
                                >
                                    <input
                                        type="hidden"
                                        name="organization"
                                        value={current.organization.id}
                                    />
                                    <input
                                        type="hidden"
                                        name="pageSize"
                                        value={parsed.data.pageSize}
                                    />
                                    {parsed.data.search && (
                                        <input
                                            type="hidden"
                                            name="search"
                                            value={parsed.data.search}
                                        />
                                    )}
                                    <label className="space-y-2 text-sm">
                                        Category
                                        <select
                                            name="categoryId"
                                            defaultValue={parsed.data.categoryId ?? ''}
                                            className="h-10 rounded-md border bg-background px-2"
                                        >
                                            <option value="">All</option>
                                            {categories.map((category) => (
                                                <option key={category.id} value={category.id}>
                                                    {category.name}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="space-y-2 text-sm">
                                        Farm
                                        <select
                                            name="farmId"
                                            defaultValue={
                                                parsed.data.attribution === 'SHARED_UNALLOCATED'
                                                    ? ''
                                                    : (parsed.data.farmId ?? '')
                                            }
                                            className="h-10 rounded-md border bg-background px-2"
                                        >
                                            <option value="">All farms</option>
                                            {current.farms.map((farm) => (
                                                <option key={farm.id} value={farm.id}>
                                                    {farm.name}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label className="space-y-2 text-sm">
                                        Attribution
                                        <select
                                            name="attribution"
                                            defaultValue={parsed.data.attribution ?? ''}
                                            className="h-10 rounded-md border bg-background px-2"
                                        >
                                            <option value="">All</option>
                                            <option value="FARM">Farm</option>
                                            <option value="SHARED_UNALLOCATED">
                                                Shared, unallocated
                                            </option>
                                        </select>
                                    </label>
                                    <label className="space-y-2 text-sm">
                                        Lifecycle
                                        <select
                                            name="status"
                                            defaultValue={parsed.data.status ?? ''}
                                            className="h-10 rounded-md border bg-background px-2"
                                        >
                                            <option value="">All</option>
                                            <option value="DRAFT">Draft</option>
                                            <option value="POSTED">Posted</option>
                                            <option value="VOIDED">Voided</option>
                                        </select>
                                    </label>
                                    <label className="space-y-2 text-sm">
                                        Payment
                                        <select
                                            name="paymentStatus"
                                            defaultValue={parsed.data.paymentStatus ?? ''}
                                            className="h-10 rounded-md border bg-background px-2"
                                        >
                                            <option value="">All</option>
                                            <option value="UNPAID">Unpaid</option>
                                            <option value="PARTIALLY_PAID">Partially paid</option>
                                            <option value="PAID">Paid</option>
                                        </select>
                                    </label>
                                    <label className="space-y-2 text-sm">
                                        From
                                        <input
                                            type="date"
                                            name="occurredFrom"
                                            defaultValue={parsed.data.occurredFrom}
                                            className="h-10 rounded-md border bg-background px-2"
                                        />
                                    </label>
                                    <label className="space-y-2 text-sm">
                                        To
                                        <input
                                            type="date"
                                            name="occurredTo"
                                            defaultValue={parsed.data.occurredTo}
                                            className="h-10 rounded-md border bg-background px-2"
                                        />
                                    </label>
                                    <Button type="submit" variant="outline" className="h-10">
                                        Apply filters
                                    </Button>
                                </form>
                            }
                            emptyTitle={
                                hasFilters || parsed.data.search
                                    ? 'No expenses match these filters.'
                                    : 'No expenses recorded yet.'
                            }
                            emptyDescription={
                                canManage
                                    ? 'Record an expense to begin tracking costs.'
                                    : 'Expenses will appear here when they are recorded.'
                            }
                            pagination={{
                                page: result.meta.page,
                                totalPages: result.meta.totalPages,
                                totalItems: result.meta.totalItems,
                                itemLabel: 'expense',
                                previousHref:
                                    result.meta.page > 1
                                        ? hrefForPage(result.meta.page - 1)
                                        : undefined,
                                nextHref:
                                    result.meta.page < result.meta.totalPages
                                        ? hrefForPage(result.meta.page + 1)
                                        : undefined,
                            }}
                        />
                        {current.permissions.includes('expense-category:manage') && (
                            <p className="text-sm">
                                <Link
                                    className="font-medium underline"
                                    prefetch={false}
                                    href={applicationHref(
                                        '/app/expense-categories',
                                        current.organization.id,
                                    )}
                                >
                                    Manage expense categories
                                </Link>
                            </p>
                        )}
                        <p className="text-sm">
                            <Link
                                className="font-medium underline"
                                prefetch={false}
                                href={applicationHref(
                                    '/app/expenses/summary',
                                    current.organization.id,
                                )}
                            >
                                View cost summary
                            </Link>
                        </p>
                    </div>
                );
            }}
        />
    );
}
