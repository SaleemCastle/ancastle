import type { Metadata } from 'next';
import Link from 'next/link';
import {
    receivableCustomerListResponseSchema,
    receivableSummarySchema,
} from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import {
    AgingBreakdown,
    FinancialAmount,
    FinancialLoading,
    FinancialMetrics,
    FinancialNotice,
    FinancialPagination,
    FinancialTable,
    financeInput,
    financePanel,
} from '@/components/receivables/financial-view';
import { Button, buttonVariants } from '@/components/ui/button';
import type { ApplicationSearch } from '@/lib/application/selection';
import { managementApi } from '@/lib/management/api';
import { formatJamaicaDate } from '@/lib/management/finance';
import { readFinancialPage } from '@/lib/management/financial-read';
import {
    customerOverdue,
    financeHref,
    financeQuery,
    readDashboardQuery,
    receivablesPath,
} from '@/lib/management/receivables';

export const metadata: Metadata = { title: 'Receivables | Ancastle Farms' };

export default function ReceivablesPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            loading={<FinancialLoading label="Loading receivables..." />}
            activePath={receivablesPath}
            title="Receivables"
            render={async ({ current }, search) => {
                if (!current?.permissions.includes('receivable:read'))
                    return (
                        <FinancialNotice
                            title="Receivables"
                            message="You do not have permission to view receivables in this organization."
                        />
                    );
                const organization = current.organization.id;
                const home = financeHref(receivablesPath, organization);
                const parsed = readDashboardQuery(search);
                if (!parsed.success)
                    return (
                        <FinancialNotice
                            title="Receivables"
                            message="Check the customer search, aging date, or page number."
                            href={home}
                            linkLabel="Clear filters"
                        />
                    );
                const filters = parsed.data;
                const base = `organizations/${organization}/receivables`;
                const result = await readFinancialPage(() =>
                    Promise.all([
                        managementApi(
                            `${base}/summary?${financeQuery({ asOfDate: filters.asOfDate })}`,
                            receivableSummarySchema,
                        ),
                        managementApi(
                            `${base}/customers?${financeQuery(filters)}`,
                            receivableCustomerListResponseSchema,
                        ),
                    ]),
                );
                if ('error' in result)
                    return (
                        <FinancialNotice
                            title="Receivables"
                            message={result.error}
                            href={
                                result.retry
                                    ? financeHref(receivablesPath, organization, filters)
                                    : undefined
                            }
                        />
                    );

                const [{ data: summary }, customers] = result.data;
                const columns = [
                    'Customer',
                    'Outstanding',
                    'Overdue',
                    'Unapplied verified cash',
                    'Aging',
                ];
                return (
                    <div className="space-y-5">
                        <header>
                            <h1 className="text-2xl font-semibold tracking-tight">Receivables</h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {current.organization.name} / Current balances aged on{' '}
                                {formatJamaicaDate(summary.asOfDate)} (Jamaica)
                            </p>
                        </header>
                        <FinancialMetrics
                            label="Organization receivables"
                            values={[
                                { label: 'Total outstanding', amount: summary.totalOutstanding },
                                { label: 'Total overdue', amount: summary.totalOverdue },
                                {
                                    label: 'Unapplied verified cash',
                                    amount: summary.unappliedVerifiedCash,
                                    note: 'Organization-wide, shown separately from receivables',
                                },
                            ]}
                        />
                        <section className={financePanel} aria-labelledby="organization-aging">
                            <h2 id="organization-aging" className="text-lg font-semibold">
                                Organization-wide aging
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                The Jamaica aging date determines how overdue each current balance
                                is. Customer statements reconstruct balances from financial events
                                through a historical cutoff.
                            </p>
                            <AgingBreakdown aging={summary.aging} />
                        </section>
                        <section className={financePanel} aria-labelledby="customer-balances">
                            <header>
                                <h2 id="customer-balances" className="text-lg font-semibold">
                                    Customer balances
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Customer balances follow the search and pagination filters
                                    below.
                                </p>
                            </header>
                            <form
                                action={receivablesPath}
                                role="search"
                                aria-label="Filter customer balances"
                                className="flex flex-wrap items-end gap-3"
                            >
                                <input type="hidden" name="organization" value={organization} />
                                <input type="hidden" name="pageSize" value={filters.pageSize} />
                                <label className="w-full text-sm font-medium sm:w-64">
                                    Customer name or code
                                    <input
                                        className={financeInput}
                                        name="search"
                                        type="search"
                                        maxLength={120}
                                        defaultValue={filters.search}
                                    />
                                </label>
                                <label className="text-sm font-medium">
                                    Aging date (Jamaica)
                                    <input
                                        className={financeInput}
                                        type="date"
                                        name="asOfDate"
                                        defaultValue={summary.asOfDate}
                                        required
                                    />
                                </label>
                                <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                                    <input
                                        type="checkbox"
                                        name="outstandingOnly"
                                        value="true"
                                        defaultChecked={filters.outstandingOnly === true}
                                        className="size-4 accent-primary"
                                    />
                                    Customers with outstanding receivables only
                                </label>
                                <Button type="submit" variant="outline">
                                    Apply filters
                                </Button>
                                <Link
                                    prefetch={false}
                                    className={buttonVariants({ variant: 'ghost' })}
                                    href={home}
                                >
                                    Clear filters
                                </Link>
                            </form>
                            <FinancialTable
                                caption="Customer receivable balances"
                                headers={columns}
                                empty="No customers match these filters."
                                rows={customers.data.map((customer) => ({
                                    id: customer.customerId,
                                    cells: {
                                        Customer: (
                                            <>
                                                <Link
                                                    prefetch={false}
                                                    className="font-medium underline underline-offset-4"
                                                    href={financeHref(
                                                        receivablesPath + '/' + customer.customerId,
                                                        organization,
                                                        { asOfDate: summary.asOfDate },
                                                    )}
                                                >
                                                    {customer.customerName}
                                                </Link>
                                                <p className="text-xs text-muted-foreground">
                                                    {customer.customerCode}
                                                </p>
                                            </>
                                        ),
                                        Outstanding: (
                                            <FinancialAmount amount={customer.totalOutstanding} />
                                        ),
                                        Overdue: (
                                            <FinancialAmount
                                                amount={customerOverdue(customer.aging)}
                                            />
                                        ),
                                        'Unapplied verified cash': (
                                            <FinancialAmount amount={customer.unappliedCash} />
                                        ),
                                        Aging: (
                                            <details>
                                                <summary className="cursor-pointer font-medium">
                                                    View aging
                                                </summary>
                                                <AgingBreakdown aging={customer.aging} compact />
                                            </details>
                                        ),
                                    },
                                }))}
                            />
                            <FinancialPagination
                                label="Customer balance pages"
                                meta={customers.meta}
                                href={(page) =>
                                    financeHref(receivablesPath, organization, { ...filters, page })
                                }
                            />
                        </section>
                    </div>
                );
            }}
        />
    );
}
