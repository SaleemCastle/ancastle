import type { Metadata } from 'next';
import Link from 'next/link';
import {
    receivableCustomerResponseSchema,
    receivableInvoiceListResponseSchema,
    resourceIdSchema,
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
    agingBuckets,
    customerOverdue,
    financeHref,
    financeQuery,
    readCustomerReceivablesQuery,
    receivablesPath,
    settlementLabels,
} from '@/lib/management/receivables';

export const metadata: Metadata = { title: 'Customer receivables | Ancastle Farms' };

export default function CustomerReceivablesPage({
    params,
    searchParams,
}: {
    params: Promise<{ customerId: string }>;
    searchParams: Promise<ApplicationSearch>;
}) {
    const title = 'Customer receivables';
    return (
        <ManagementPage
            searchParams={searchParams}
            loading={<FinancialLoading label="Loading customer receivables..." />}
            activePath={receivablesPath}
            title={title}
            render={async ({ current }, search) => {
                if (!current?.permissions.includes('receivable:read'))
                    return (
                        <FinancialNotice
                            title={title}
                            message="You do not have permission to view receivables in this organization."
                        />
                    );
                const organization = current.organization.id;
                const home = financeHref(receivablesPath, organization);
                const id = resourceIdSchema.safeParse((await params).customerId);
                if (!id.success)
                    return (
                        <FinancialNotice
                            title={title}
                            message="This customer is unavailable."
                            href={home}
                            linkLabel="Back to receivables"
                        />
                    );
                const path = receivablesPath + '/' + id.data;
                const parsed = readCustomerReceivablesQuery(search);
                if (!parsed.success || parsed.data.status === 'PAID')
                    return (
                        <FinancialNotice
                            title={title}
                            message="Check the aging date, invoice filters, or page number."
                            href={financeHref(path, organization)}
                            linkLabel="Clear filters"
                        />
                    );

                const filters = parsed.data;
                const base = `organizations/${organization}/receivables`;
                const result = await readFinancialPage(() =>
                    Promise.all([
                        managementApi(
                            `${base}/customers/${id.data}?${financeQuery({ asOfDate: filters.asOfDate })}`,
                            receivableCustomerResponseSchema,
                        ),
                        managementApi(
                            `${base}/invoices?${financeQuery({ ...filters, customerId: id.data })}`,
                            receivableInvoiceListResponseSchema,
                        ),
                    ]),
                );
                if ('error' in result)
                    return (
                        <FinancialNotice
                            title={title}
                            message={result.error}
                            href={result.retry ? financeHref(path, organization, filters) : home}
                            linkLabel={result.retry ? 'Try again' : 'Back to receivables'}
                        />
                    );

                const [{ data: customer }, invoices] = result.data;
                const canReadInvoice = current.permissions.includes('invoice:read');
                const headers = ['Invoice', 'Due date', 'Outstanding', 'Settlement', 'Aging'];
                return (
                    <div className="space-y-5">
                        <Link
                            prefetch={false}
                            className="text-sm underline"
                            href={financeHref(receivablesPath, organization, {
                                asOfDate: customer.asOfDate,
                            })}
                        >
                            Back to receivables
                        </Link>
                        <header className="flex flex-wrap items-end justify-between gap-3">
                            <div>
                                <h1 className="wrap-anywhere text-2xl font-semibold">
                                    {customer.customerName} receivables
                                </h1>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {customer.customerCode} / Current balances aged on{' '}
                                    {formatJamaicaDate(customer.asOfDate)} (Jamaica)
                                </p>
                            </div>
                            <nav
                                aria-label="Customer account pages"
                                className="flex flex-wrap gap-2"
                            >
                                {current.permissions.includes('customer:read') && (
                                    <Link
                                        prefetch={false}
                                        className={buttonVariants({ variant: 'outline' })}
                                        href={financeHref(
                                            '/app/customers/' + id.data,
                                            organization,
                                        )}
                                    >
                                        Customer details
                                    </Link>
                                )}
                                {current.permissions.includes('statement:read') && (
                                    <Link
                                        prefetch={false}
                                        className={buttonVariants()}
                                        href={financeHref(path + '/statement', organization)}
                                    >
                                        View statement
                                    </Link>
                                )}
                            </nav>
                        </header>
                        <FinancialMetrics
                            label="Customer receivable totals"
                            values={[
                                { label: 'Total outstanding', amount: customer.totalOutstanding },
                                { label: 'Total overdue', amount: customerOverdue(customer.aging) },
                                {
                                    label: 'Unapplied verified cash',
                                    amount: customer.unappliedCash,
                                    note: 'Verified funds available for allocation.',
                                },
                            ]}
                        />
                        <section className={financePanel} aria-labelledby="customer-aging">
                            <h2 id="customer-aging" className="text-lg font-semibold">
                                Aging breakdown
                            </h2>
                            <AgingBreakdown aging={customer.aging} />
                        </section>
                        <section className={financePanel} aria-labelledby="outstanding-invoices">
                            <h2 id="outstanding-invoices" className="text-lg font-semibold">
                                Outstanding invoices
                            </h2>
                            <form
                                action={path}
                                aria-label="Filter outstanding invoices"
                                className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
                            >
                                <input type="hidden" name="organization" value={organization} />
                                <input type="hidden" name="pageSize" value={filters.pageSize} />
                                <label className="text-sm font-medium">
                                    Settlement status
                                    <select
                                        className={financeInput}
                                        name="status"
                                        defaultValue={filters.status}
                                    >
                                        <option value="UNPAID">Unpaid</option>
                                        <option value="PARTIALLY_PAID">Partially settled</option>
                                    </select>
                                </label>
                                <label className="text-sm font-medium">
                                    Aging bucket
                                    <select
                                        className={financeInput}
                                        name="agingBucket"
                                        defaultValue={filters.agingBucket ?? ''}
                                    >
                                        <option value="">All buckets</option>
                                        {Object.entries(agingBuckets).map(([value, { label }]) => (
                                            <option key={value} value={value}>
                                                {label}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <label className="text-sm font-medium">
                                    Overdue
                                    <select
                                        className={financeInput}
                                        name="overdue"
                                        defaultValue={
                                            filters.overdue === undefined
                                                ? ''
                                                : String(filters.overdue)
                                        }
                                    >
                                        <option value="">Any due date</option>
                                        <option value="true">Overdue only</option>
                                        <option value="false">Not overdue</option>
                                    </select>
                                </label>
                                <label className="text-sm font-medium">
                                    Aging date (Jamaica)
                                    <input
                                        className={financeInput}
                                        type="date"
                                        name="asOfDate"
                                        required
                                        defaultValue={customer.asOfDate}
                                    />
                                </label>
                                <div className="flex flex-wrap gap-2 sm:col-span-2">
                                    <Button type="submit" variant="outline">
                                        Apply filters
                                    </Button>
                                    <Link
                                        prefetch={false}
                                        className={buttonVariants({ variant: 'ghost' })}
                                        href={financeHref(path, organization)}
                                    >
                                        Clear filters
                                    </Link>
                                </div>
                            </form>
                            <FinancialTable
                                caption="Outstanding invoices"
                                headers={headers}
                                empty="No outstanding invoices match these filters."
                                rows={invoices.data.map((invoice) => ({
                                    id: invoice.invoiceId,
                                    cells: {
                                        Invoice: canReadInvoice ? (
                                            <Link
                                                prefetch={false}
                                                className="font-medium underline underline-offset-4"
                                                href={financeHref(
                                                    '/app/invoices/' + invoice.invoiceId,
                                                    organization,
                                                )}
                                            >
                                                {invoice.invoiceNumber}
                                            </Link>
                                        ) : (
                                            invoice.invoiceNumber
                                        ),
                                        'Due date': (
                                            <time dateTime={invoice.dueAt}>
                                                {formatJamaicaDate(invoice.dueAt)}
                                            </time>
                                        ),
                                        Outstanding: (
                                            <FinancialAmount amount={invoice.outstandingAmount} />
                                        ),
                                        Settlement: settlementLabels[invoice.status],
                                        Aging: invoice.overdue ? (
                                            <span className="font-medium">
                                                {invoice.daysOverdue}{' '}
                                                {invoice.daysOverdue === 1 ? 'day' : 'days'} overdue
                                            </span>
                                        ) : (
                                            agingBuckets[invoice.agingBucket].label
                                        ),
                                    },
                                }))}
                            />
                            <FinancialPagination
                                label="Outstanding invoice pages"
                                meta={invoices.meta}
                                href={(page) =>
                                    financeHref(path, organization, { ...filters, page })
                                }
                            />
                        </section>
                    </div>
                );
            }}
        />
    );
}
