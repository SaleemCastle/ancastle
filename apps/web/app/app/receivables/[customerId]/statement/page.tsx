import type { Metadata } from 'next';
import Link from 'next/link';
import { customerStatementResponseSchema, resourceIdSchema } from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import {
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
import { formatJamaicaDate, formatJamaicaTimestamp } from '@/lib/management/finance';
import { readFinancialPage } from '@/lib/management/financial-read';
import {
    financeHref,
    financeQuery,
    readStatementQuery,
    receivablesPath,
    statementLabels,
} from '@/lib/management/receivables';

export const metadata: Metadata = { title: 'Customer statement | Ancastle Farms' };

export default function StatementPage({
    params,
    searchParams,
}: {
    params: Promise<{ customerId: string }>;
    searchParams: Promise<ApplicationSearch>;
}) {
    const title = 'Customer statement';
    return (
        <ManagementPage
            searchParams={searchParams}
            loading={<FinancialLoading label="Loading customer statement..." />}
            activePath={receivablesPath}
            title={title}
            render={async ({ current }, search) => {
                if (!current?.permissions.includes('statement:read'))
                    return (
                        <FinancialNotice
                            title={title}
                            message="You do not have permission to view customer statements in this organization."
                        />
                    );
                const organization = current.organization.id;
                const id = resourceIdSchema.safeParse((await params).customerId);
                if (!id.success)
                    return (
                        <FinancialNotice title={title} message="This customer is unavailable." />
                    );
                const path = receivablesPath + '/' + id.data + '/statement';
                const valid = readStatementQuery(search);
                if (!valid.success)
                    return (
                        <FinancialNotice
                            title={title}
                            message="Enter an inclusive date range with the start on or before the end. A custom cutoff must include its UTC offset."
                            href={financeHref(path, organization)}
                            linkLabel="Reset statement dates"
                        />
                    );
                const filters = valid.data;
                const result = await readFinancialPage(() =>
                    managementApi(
                        `organizations/${organization}/customers/${id.data}/statements?${financeQuery(filters)}`,
                        customerStatementResponseSchema,
                    ),
                );
                if ('error' in result)
                    return (
                        <FinancialNotice
                            title={title}
                            message={result.error}
                            href={
                                result.retry ? financeHref(path, organization, filters) : undefined
                            }
                        />
                    );

                const { data: statement } = result.data;
                const canReadInvoice = current.permissions.includes('invoice:read');
                return (
                    <div className="space-y-5">
                        <nav
                            aria-label="Customer account pages"
                            className="flex flex-wrap gap-3 text-sm underline"
                        >
                            {current.permissions.includes('receivable:read') && (
                                <Link
                                    prefetch={false}
                                    href={financeHref(
                                        receivablesPath + '/' + id.data,
                                        organization,
                                    )}
                                >
                                    Back to customer receivables
                                </Link>
                            )}
                            {current.permissions.includes('customer:read') && (
                                <Link
                                    prefetch={false}
                                    href={financeHref('/app/customers/' + id.data, organization)}
                                >
                                    Customer details
                                </Link>
                            )}
                        </nav>
                        <header>
                            <h1 className="wrap-anywhere text-2xl font-semibold">
                                Statement for {statement.customerName}
                            </h1>
                            <p className="mt-1 text-sm text-muted-foreground">
                                {statement.customerCode}
                            </p>
                        </header>
                        <section className={financePanel} aria-labelledby="statement-period">
                            <h2 id="statement-period" className="text-lg font-semibold">
                                Statement period
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                Statement balances are reconstructed from financial events through
                                the cutoff below.
                            </p>
                            <form
                                action={path}
                                aria-label="Statement date range"
                                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
                            >
                                <input type="hidden" name="organization" value={organization} />
                                <input type="hidden" name="pageSize" value={filters.pageSize} />
                                <label className="text-sm font-medium">
                                    From date (Jamaica)
                                    <input
                                        className={financeInput}
                                        type="date"
                                        name="from"
                                        required
                                        defaultValue={filters.from}
                                    />
                                </label>
                                <label className="text-sm font-medium">
                                    To date (Jamaica)
                                    <input
                                        className={financeInput}
                                        type="date"
                                        name="to"
                                        required
                                        defaultValue={filters.to}
                                    />
                                </label>
                                <details
                                    className="text-sm sm:col-span-2 lg:col-span-1"
                                    open={Boolean(filters.asOf) || undefined}
                                >
                                    <summary className="cursor-pointer font-medium">
                                        Custom cutoff
                                    </summary>
                                    <label className="mt-1 block">
                                        As-of timestamp with offset
                                        <input
                                            className={financeInput}
                                            type="text"
                                            name="asOf"
                                            maxLength={40}
                                            placeholder="2026-11-26T12:00:00-05:00"
                                            defaultValue={filters.asOf}
                                        />
                                    </label>
                                </details>
                                <div className="flex flex-wrap gap-2 sm:col-span-2">
                                    <Button type="submit" variant="outline">
                                        Show statement
                                    </Button>
                                    <Link
                                        prefetch={false}
                                        className={buttonVariants({ variant: 'ghost' })}
                                        href={financeHref(path, organization)}
                                    >
                                        Reset statement dates
                                    </Link>
                                </div>
                            </form>
                            <dl className="grid gap-2 text-sm sm:grid-cols-2">
                                <div>
                                    <dt className="font-medium">Dates included</dt>
                                    <dd>
                                        {formatJamaicaDate(statement.from)} to{' '}
                                        {formatJamaicaDate(statement.to)}
                                    </dd>
                                </div>
                                <div>
                                    <dt className="font-medium">As-of timestamp (Jamaica)</dt>
                                    <dd>
                                        <time dateTime={statement.asOfAt}>
                                            {formatJamaicaTimestamp(statement.asOfAt)}
                                        </time>
                                    </dd>
                                </div>
                            </dl>
                        </section>
                        <FinancialMetrics
                            label="Statement balances"
                            values={[
                                { label: 'Opening balance', amount: statement.openingBalance },
                                { label: 'Closing balance', amount: statement.closingBalance },
                                {
                                    label: 'Unapplied verified cash',
                                    amount: statement.unappliedCash,
                                    note: 'Available at the statement cutoff.',
                                },
                            ]}
                        />
                        <section className={financePanel} aria-labelledby="statement-entries">
                            <h2 id="statement-entries" className="text-lg font-semibold">
                                Statement entries
                            </h2>
                            <FinancialTable
                                caption="Historical statement entries"
                                headers={[
                                    'Date (Jamaica)',
                                    'Entry',
                                    'Invoice',
                                    'Direction',
                                    'Amount',
                                ]}
                                empty="There are no statement entries in this period."
                                rows={statement.entries.map((entry) => ({
                                    id: entry.id,
                                    cells: {
                                        'Date (Jamaica)': (
                                            <time dateTime={entry.businessDate}>
                                                {formatJamaicaDate(entry.businessDate)}
                                            </time>
                                        ),
                                        Entry: statementLabels[entry.type],
                                        Invoice: canReadInvoice ? (
                                            <Link
                                                prefetch={false}
                                                className="font-medium underline underline-offset-4"
                                                href={financeHref(
                                                    '/app/invoices/' + entry.invoiceId,
                                                    organization,
                                                )}
                                            >
                                                {entry.invoiceNumber}
                                            </Link>
                                        ) : (
                                            entry.invoiceNumber
                                        ),
                                        Direction:
                                            entry.direction === 'CREDIT' ? 'Credit' : 'Debit',
                                        Amount: <FinancialAmount amount={entry.amount} />,
                                    },
                                }))}
                            />
                            <FinancialPagination
                                label="Statement pages"
                                meta={statement.meta}
                                href={(page) =>
                                    financeHref(path, organization, {
                                        ...filters,
                                        asOf: statement.asOfAt,
                                        page,
                                    })
                                }
                            />
                        </section>
                    </div>
                );
            }}
        />
    );
}
