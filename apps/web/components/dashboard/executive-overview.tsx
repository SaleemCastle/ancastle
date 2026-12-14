import Link from 'next/link';
import { ArrowUpRight, CircleAlert, TrendingUp } from 'lucide-react';
import type { DeliveryPerformanceReport } from '@ancastle/types';
import type { ReactNode } from 'react';
import type { ExecutiveDashboardReports } from '@/lib/reporting/dashboard-data';
import { formatCount, formatJmd, jmdPeriodDelta, trendBarPercent } from '@/lib/reporting/dashboard';
import { applicationHref } from '@/lib/application/selection';

function ReportStatus({ message }: { message: string }) {
    return (
        <div className="flex items-start gap-2 rounded-xl bg-muted/70 p-4 text-sm text-muted-foreground">
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{message}</p>
        </div>
    );
}

function MetricCard({
    label,
    value,
    note,
    trend,
    href,
    organizationId,
    farmId,
}: {
    label: string;
    value: string;
    note: string;
    trend?: string;
    href: string;
    organizationId: string;
    farmId: string | null;
}) {
    return (
        <article className="flex min-h-36 flex-col rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
            <p className="text-sm font-medium text-muted-foreground">{label}</p>
            <p className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">{value}</p>
            <div className="mt-auto flex items-end justify-between gap-3 pt-3">
                <div>
                    <p className="text-xs leading-5 text-muted-foreground">{note}</p>
                    {trend && <p className="mt-1 text-xs font-medium text-foreground">{trend}</p>}
                </div>
                <Link
                    prefetch={false}
                    href={applicationHref(href, organizationId, farmId ?? undefined)}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
                >
                    Details <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </Link>
            </div>
        </article>
    );
}

function ReportSection({
    title,
    description,
    state,
    children,
}: {
    title: string;
    description: string;
    state: { status: 'ready' } | { status: 'unavailable'; message: string };
    children: ReactNode;
}) {
    return (
        <section className="space-y-3" aria-label={title}>
            <div>
                <h3 className="text-base font-semibold">{title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            </div>
            {state.status === 'unavailable' ? <ReportStatus message={state.message} /> : children}
        </section>
    );
}

function DeliveryTrend({ rows }: { rows: DeliveryPerformanceReport['byScheduledDate'] }) {
    const maximum = rows.reduce((top, row) => {
        const runs = BigInt(row.runCount);
        const completed = BigInt(row.completedRunCount);
        return runs > top ? runs : completed > top ? completed : top;
    }, BigInt(0));
    if (!rows.length) {
        return (
            <p className="rounded-xl bg-muted/70 p-5 text-sm text-muted-foreground">
                No delivery runs were scheduled in this date range.
            </p>
        );
    }

    return (
        <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h4 className="font-semibold">Delivery schedule trend</h4>
                    <p className="mt-1 text-xs text-muted-foreground">
                        Run counts by scheduled date. Completed runs are a subset of runs.
                    </p>
                </div>
                <div className="flex gap-4 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-sm bg-emerald-700" /> Runs
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                        <span className="size-2.5 rounded-sm bg-lime-500" /> Completed
                    </span>
                </div>
            </div>
            <ol
                role="img"
                aria-label="Delivery runs and completed runs by scheduled date"
                className="flex min-h-44 items-end gap-1 overflow-x-auto border-b border-border pb-2"
            >
                {rows.map((row) => (
                    <li
                        key={row.scheduledDate}
                        title={`${row.scheduledDate}: ${row.runCount} runs, ${row.completedRunCount} completed`}
                        className="flex min-w-7 flex-1 flex-col items-center justify-end gap-1"
                    >
                        <span className="sr-only">
                            {row.scheduledDate}: {formatCount(row.runCount)} runs,{' '}
                            {formatCount(row.completedRunCount)} completed
                        </span>
                        <div className="flex h-36 w-full items-end justify-center gap-0.5">
                            <span
                                className="w-2/5 rounded-t-sm bg-emerald-700"
                                style={{
                                    height: `${Math.max(2, trendBarPercent(row.runCount, maximum))}%`,
                                }}
                                aria-hidden="true"
                            />
                            <span
                                className="w-2/5 rounded-t-sm bg-lime-500"
                                style={{
                                    height: `${Math.max(2, trendBarPercent(row.completedRunCount, maximum))}%`,
                                }}
                                aria-hidden="true"
                            />
                        </div>
                        <time
                            dateTime={row.scheduledDate}
                            className="text-[10px] text-muted-foreground"
                        >
                            {row.scheduledDate.slice(5)}
                        </time>
                    </li>
                ))}
            </ol>
            <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                <TrendingUp className="size-3.5" aria-hidden="true" />
                Scheduled-date trends use Jamaica calendar dates.
            </p>
        </div>
    );
}

export function ExecutiveOverview({
    reports,
    period,
    organizationId,
    farmId,
}: {
    reports: ExecutiveDashboardReports;
    period: { fromDate: string; toDate: string };
    organizationId: string;
    farmId: string | null;
}) {
    const card = (label: string, value: string, note: string, href: string, trend?: string) => (
        <MetricCard
            key={label}
            label={label}
            value={value}
            note={note}
            trend={trend}
            href={href}
            organizationId={organizationId}
            farmId={farmId}
        />
    );
    const grid = (cards: ReactNode[]) => (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards}</div>
    );
    const moneyTrend = (current: string, previous: string | undefined) => {
        if (previous === undefined) return undefined;
        const delta = jmdPeriodDelta(current, previous);
        if (delta === null) return undefined;
        const sign = delta.startsWith('+') ? '+' : delta.startsWith('-') ? '−' : '';
        return `Change vs previous equal-length period: ${sign}${formatJmd(delta.replace(/^[+-]/, ''))}`;
    };

    return (
        <section className="space-y-8" aria-labelledby="executive-overview-title">
            <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-sm font-medium text-primary">BUSINESS SNAPSHOT</p>
                    <h2 id="executive-overview-title" className="mt-1 text-2xl font-semibold">
                        Executive overview
                    </h2>
                </div>
                <p className="text-sm text-muted-foreground">
                    {period.fromDate} to {period.toDate} · Jamaica dates
                </p>
            </header>

            <div className="space-y-8">
                {reports.sales && (
                    <ReportSection
                        title="Orders and fulfilment"
                        description="Confirmed order value is not revenue; fulfilled value is shown separately."
                        state={reports.sales}
                    >
                        {reports.sales.status === 'ready' &&
                            grid([
                                card(
                                    'Confirmed orders',
                                    formatCount(reports.sales.value.summary.confirmedOrderCount),
                                    'Confirmed during the selected period',
                                    '/app/orders',
                                ),
                                card(
                                    'Confirmed order value',
                                    formatJmd(reports.sales.value.summary.confirmedOrderValueJmd),
                                    'Order value, not recognized revenue',
                                    '/app/orders',
                                    reports.previousSales?.status === 'ready'
                                        ? moneyTrend(
                                              reports.sales.value.summary.confirmedOrderValueJmd,
                                              reports.previousSales.value.summary
                                                  .confirmedOrderValueJmd,
                                          )
                                        : undefined,
                                ),
                                card(
                                    'Fulfilled value',
                                    formatJmd(reports.sales.value.summary.fulfilledValueJmd),
                                    'Fulfilment value in the selected period',
                                    '/app/orders',
                                ),
                            ])}
                    </ReportSection>
                )}

                {reports.finance && (
                    <ReportSection
                        title="Receipts and receivables"
                        description={`Period activity uses ${period.fromDate}–${period.toDate}; outstanding balances are as of ${period.toDate}.`}
                        state={reports.finance}
                    >
                        {reports.finance.status === 'ready' &&
                            grid([
                                card(
                                    'Issued invoices',
                                    formatJmd(reports.finance.value.summary.invoicedRevenueJmd),
                                    `${formatCount(reports.finance.value.summary.issuedInvoiceCount)} issued in period`,
                                    '/app/receivables',
                                ),
                                card(
                                    'Verified receipts',
                                    formatJmd(reports.finance.value.summary.verifiedReceiptsJmd),
                                    'Verified payment events in period',
                                    '/app/receivables',
                                    reports.previousFinance?.status === 'ready'
                                        ? moneyTrend(
                                              reports.finance.value.summary.verifiedReceiptsJmd,
                                              reports.previousFinance.value.summary
                                                  .verifiedReceiptsJmd,
                                          )
                                        : undefined,
                                ),
                                card(
                                    'Outstanding receivables',
                                    formatJmd(reports.finance.value.summary.outstandingJmd),
                                    'Open invoice balances as of period end',
                                    '/app/receivables',
                                ),
                                card(
                                    'Overdue receivables',
                                    formatJmd(reports.finance.value.summary.overdueJmd),
                                    'Aged as of period end',
                                    '/app/receivables',
                                ),
                            ])}
                    </ReportSection>
                )}

                {reports.expenses && (
                    <ReportSection
                        title="Expense costs"
                        description="Posted purchase costs use expense occurrence dates. Shared costs stay unallocated."
                        state={reports.expenses}
                    >
                        {reports.expenses.status === 'ready' &&
                            grid([
                                card(
                                    'Farm-attributed costs',
                                    formatJmd(reports.expenses.value.summary.farmAttributedCostJmd),
                                    'Posted costs attributed to farms',
                                    '/app/expenses/summary',
                                    reports.previousExpenses?.status === 'ready'
                                        ? moneyTrend(
                                              reports.expenses.value.summary.farmAttributedCostJmd,
                                              reports.previousExpenses.value.summary
                                                  .farmAttributedCostJmd,
                                          )
                                        : undefined,
                                ),
                                card(
                                    'Shared unallocated costs',
                                    formatJmd(
                                        reports.expenses.value.summary.sharedUnallocatedCostJmd,
                                    ),
                                    'Reported separately; not allocated to farms',
                                    '/app/expenses/summary',
                                    reports.previousExpenses?.status === 'ready'
                                        ? moneyTrend(
                                              reports.expenses.value.summary
                                                  .sharedUnallocatedCostJmd,
                                              reports.previousExpenses.value.summary
                                                  .sharedUnallocatedCostJmd,
                                          )
                                        : undefined,
                                ),
                                card(
                                    'Recorded expense payments',
                                    formatJmd(
                                        reports.expenses.value.summary.recordedCashPaymentsJmd,
                                    ),
                                    'Payment events, separate from posted costs',
                                    '/app/expenses/summary',
                                ),
                            ])}
                    </ReportSection>
                )}

                {(reports.inventory || reports.flocks || reports.delivery) && (
                    <section className="space-y-6" aria-label="Farm operations">
                        <div>
                            <h3 className="text-base font-semibold">Farm operations</h3>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Inventory and flock figures are current snapshots; delivery uses
                                scheduled dates.
                            </p>
                        </div>
                        {reports.inventory && (
                            <ReportSection
                                title="Inventory"
                                description="Quantities are not inventory valuation."
                                state={reports.inventory}
                            >
                                {reports.inventory.status === 'ready' &&
                                    grid([
                                        card(
                                            'Low-stock items',
                                            formatCount(
                                                reports.inventory.value.summary.lowStockItemCount,
                                            ),
                                            'Current threshold checks',
                                            '/app/inventory/stock',
                                        ),
                                        card(
                                            'Out-of-stock items',
                                            formatCount(
                                                reports.inventory.value.summary.outOfStockItemCount,
                                            ),
                                            'Current stock movement balance',
                                            '/app/inventory/stock',
                                        ),
                                    ])}
                            </ReportSection>
                        )}
                        {reports.flocks && (
                            <ReportSection
                                title="Flocks"
                                description="Population and mortality are current ledger totals, not historical snapshots."
                                state={reports.flocks}
                            >
                                {reports.flocks.status === 'ready' &&
                                    grid([
                                        card(
                                            'Flocks',
                                            formatCount(reports.flocks.value.pagination.totalItems),
                                            'Visible in the selected farm',
                                            '/app/flocks',
                                        ),
                                    ])}
                            </ReportSection>
                        )}
                        {reports.delivery && (
                            <ReportSection
                                title="Delivery performance"
                                description="Run and stop counts use separate denominators; on-time rate includes only timestamped completed stops."
                                state={reports.delivery}
                            >
                                {reports.delivery.status === 'ready' && (
                                    <>
                                        {grid([
                                            card(
                                                'Delivery runs',
                                                formatCount(
                                                    reports.delivery.value.summary.runCount,
                                                ),
                                                'Runs scheduled in selected period',
                                                '/app/delivery-runs/summary',
                                            ),
                                            card(
                                                'Completed runs',
                                                formatCount(
                                                    reports.delivery.value.summary
                                                        .completedRunCount,
                                                ),
                                                'Completed run count; not stop count',
                                                '/app/delivery-runs/summary',
                                            ),
                                            card(
                                                'On-time completion',
                                                reports.delivery.value.summary.onTimeCompletionRate
                                                    .value === null
                                                    ? 'Unavailable'
                                                    : `${reports.delivery.value.summary.onTimeCompletionRate.value}%`,
                                                `${formatCount(reports.delivery.value.summary.onTimeEligibleStopCount)} eligible completed stops`,
                                                '/app/delivery-runs/summary',
                                            ),
                                        ])}
                                        <DeliveryTrend
                                            rows={reports.delivery.value.byScheduledDate}
                                        />
                                    </>
                                )}
                            </ReportSection>
                        )}
                    </section>
                )}

                {!reports.sales &&
                    !reports.finance &&
                    !reports.expenses &&
                    !reports.inventory &&
                    !reports.flocks &&
                    !reports.delivery && (
                        <p className="rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
                            No report panels are available for your current permissions.
                        </p>
                    )}
            </div>
        </section>
    );
}
