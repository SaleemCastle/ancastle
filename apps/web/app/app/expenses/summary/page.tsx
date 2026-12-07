import type { Metadata } from 'next';
import Link from 'next/link';
import {
    expenseCostSummaryQuerySchema,
    expenseCostSummaryResponseSchema,
} from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import { Button } from '@/components/ui/button';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { expenseCategories } from '@/lib/management/expense-choices';
import { formatJamaicaDate, formatJmdAmount } from '@/lib/management/finance';

export const metadata: Metadata = { title: 'Expense summary | Ancastle Farms' };

function scalar(value: string | string[] | undefined) {
    return typeof value === 'string' ? value : undefined;
}

function SummaryTable({
    title,
    headers,
    rows,
    empty,
}: {
    title: string;
    headers: string[];
    rows: { key: string; cells: string[] }[];
    empty: string;
}) {
    return (
        <section className="overflow-hidden rounded-2xl border bg-card">
            <h2 className="p-4 text-lg font-semibold">{title}</h2>
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <caption className="sr-only">{title}</caption>
                    <thead className="border-y bg-muted/40 text-xs uppercase text-muted-foreground">
                        <tr>
                            {headers.map((header) => (
                                <th key={header} scope="col" className="px-4 py-3 font-medium">
                                    {header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.length ? (
                            rows.map((row) => (
                                <tr key={row.key} className="border-b last:border-0">
                                    {row.cells.map((cell, index) => (
                                        <td
                                            key={`${row.key}-${index}`}
                                            className="px-4 py-3 tabular-nums"
                                        >
                                            {cell}
                                        </td>
                                    ))}
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td
                                    colSpan={headers.length}
                                    className="px-4 py-6 text-muted-foreground"
                                >
                                    {empty}
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

export default function ExpenseSummaryPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/expenses"
            title="Expense summary"
            render={async (context, search) => {
                const current = context.current!;
                if (!current.permissions.includes('expense:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const parsed = expenseCostSummaryQuerySchema.safeParse({
                    categoryId: scalar(search.categoryId),
                    farmId: scalar(search.farmId),
                    occurredFrom: scalar(search.occurredFrom),
                    occurredTo: scalar(search.occurredTo),
                });
                if (!parsed.success) throw new ManagementApiError('VALIDATION_ERROR');
                const query = new URLSearchParams();
                for (const [key, value] of Object.entries(parsed.data))
                    if (value !== undefined) query.set(key, value);
                const [summary, categories] = await Promise.all([
                    managementApi(
                        `organizations/${current.organization.id}/expenses/summary?${query}`,
                        expenseCostSummaryResponseSchema,
                    ),
                    expenseCategories(current.organization.id),
                ]);
                const categoryNames = new Map(
                    categories.map((category) => [category.id, category.name]),
                );
                const scopeLabel = parsed.data.farmId
                    ? (current.farms.find((farm) => farm.id === parsed.data.farmId)?.name ??
                      'Selected farm')
                    : 'Accessible organization scope';
                const summaryHref = applicationHref(
                    '/app/expenses/summary',
                    current.organization.id,
                );
                return (
                    <div className="space-y-5">
                        <header className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <h1 className="text-2xl font-semibold tracking-tight">
                                    Expense cost summary
                                </h1>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {current.organization.name} · {scopeLabel}
                                </p>
                            </div>
                            <Link
                                prefetch={false}
                                href={applicationHref('/app/expenses', current.organization.id)}
                                className="inline-flex h-10 items-center justify-center rounded-md border px-4 text-sm font-medium"
                            >
                                Back to expenses
                            </Link>
                        </header>

                        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
                            Posted purchase costs are grouped by incurred date. Draft and voided
                            expenses are excluded. Payment events track settlement separately and do
                            not change recognized cost. Shared costs remain unallocated and are
                            never distributed across farms.
                        </p>

                        <form
                            action={summaryHref}
                            role="search"
                            aria-label="Filter expense summary"
                            className="grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-5"
                        >
                            <input
                                type="hidden"
                                name="organization"
                                value={current.organization.id}
                            />
                            <label className="space-y-2 text-sm font-medium">
                                Category
                                <select
                                    name="categoryId"
                                    defaultValue={parsed.data.categoryId ?? ''}
                                    className="h-10 w-full rounded-md border bg-background px-2"
                                >
                                    <option value="">All categories</option>
                                    {categories.map((category) => (
                                        <option key={category.id} value={category.id}>
                                            {category.name}
                                            {!category.isActive ? ' (archived)' : ''}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="space-y-2 text-sm font-medium">
                                Farm
                                <select
                                    name="farmId"
                                    defaultValue={parsed.data.farmId ?? ''}
                                    className="h-10 w-full rounded-md border bg-background px-2"
                                >
                                    <option value="">All accessible farms</option>
                                    {current.farms.map((farm) => (
                                        <option key={farm.id} value={farm.id}>
                                            {farm.name} ({farm.code})
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label className="space-y-2 text-sm font-medium">
                                Incurred from
                                <input
                                    type="date"
                                    name="occurredFrom"
                                    defaultValue={parsed.data.occurredFrom}
                                    className="h-10 w-full rounded-md border bg-background px-2"
                                />
                            </label>
                            <label className="space-y-2 text-sm font-medium">
                                Incurred to
                                <input
                                    type="date"
                                    name="occurredTo"
                                    defaultValue={parsed.data.occurredTo}
                                    className="h-10 w-full rounded-md border bg-background px-2"
                                />
                            </label>
                            <div className="flex items-end">
                                <Button type="submit" variant="outline" className="w-full">
                                    Apply filters
                                </Button>
                            </div>
                        </form>

                        <section
                            aria-label="Posted cost totals"
                            className="grid gap-3 sm:grid-cols-3"
                        >
                            {[
                                { label: 'Total posted costs', amount: summary.data.totalPosted },
                                {
                                    label: 'Farm attributed',
                                    amount: summary.data.farmAttributedTotal,
                                },
                                {
                                    label: 'Shared, unallocated',
                                    amount: summary.data.sharedUnallocatedTotal,
                                },
                            ].map((metric) => (
                                <dl
                                    key={metric.label}
                                    className="min-w-0 rounded-2xl border bg-card p-4"
                                >
                                    <dt className="text-sm text-muted-foreground">
                                        {metric.label}
                                    </dt>
                                    <dd className="mt-1 text-xl font-semibold tabular-nums">
                                        {formatJmdAmount(metric.amount)}
                                    </dd>
                                </dl>
                            ))}
                        </section>

                        <div className="grid gap-5 xl:grid-cols-2">
                            <SummaryTable
                                title="Costs by incurred date"
                                headers={['Date (Jamaica)', 'Posted cost']}
                                rows={summary.data.byDate.map((row) => ({
                                    key: row.date,
                                    cells: [
                                        formatJamaicaDate(row.date),
                                        formatJmdAmount(row.amount),
                                    ],
                                }))}
                                empty="No posted costs match this period."
                            />
                            <SummaryTable
                                title="Costs by category"
                                headers={['Category', 'Posted cost']}
                                rows={summary.data.byCategory.map((row) => ({
                                    key: row.categoryId,
                                    cells: [
                                        categoryNames.get(row.categoryId) ?? row.categoryName,
                                        formatJmdAmount(row.amount),
                                    ],
                                }))}
                                empty="No category costs match these filters."
                            />
                            <SummaryTable
                                title="Farm attributed costs"
                                headers={['Farm', 'Posted cost']}
                                rows={summary.data.byFarm.map((row) => ({
                                    key: row.farmId,
                                    cells: [row.farmName, formatJmdAmount(row.amount)],
                                }))}
                                empty="No farm attributed costs match these filters."
                            />
                        </div>
                    </div>
                );
            }}
        />
    );
}
