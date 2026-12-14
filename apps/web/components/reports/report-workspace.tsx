import Link from 'next/link';
import { ArrowLeft, ArrowRight, CircleAlert, Download, FileBarChart } from 'lucide-react';
import type { ReactNode } from 'react';
import { z } from 'zod';
import {
    deliveryPerformanceReportResponseSchema,
    expensePerformanceReportResponseSchema,
    financePerformanceReportResponseSchema,
    flockPerformanceReportResponseSchema,
    inventoryPerformanceReportResponseSchema,
    salesPerformanceReportResponseSchema,
} from '@ancastle/validation';
import { formatCount, formatJmd, jmdPeriodDelta, trendBarPercent } from '@/lib/reporting/dashboard';
import { applicationHref } from '@/lib/application/selection';
import { workspaceExportHref, type ReportOption, type ReportType } from '@/lib/reporting/workspace';
import type { WorkspaceReportResult } from '@/lib/reporting/workspace-data';

type Period = { fromDate: string; toDate: string } | null;
type InventoryPerformanceReport = z.infer<
    typeof inventoryPerformanceReportResponseSchema
>['data']['report'];
type FlockPerformanceReport = z.infer<
    typeof flockPerformanceReportResponseSchema
>['data']['report'];
type SalesPerformanceReport = z.infer<
    typeof salesPerformanceReportResponseSchema
>['data']['report'];
type FinancePerformanceReport = z.infer<
    typeof financePerformanceReportResponseSchema
>['data']['report'];
type ExpensePerformanceReport = z.infer<
    typeof expensePerformanceReportResponseSchema
>['data']['report'];
type DeliveryPerformanceReport = z.infer<
    typeof deliveryPerformanceReportResponseSchema
>['data']['report'];

function dateLabel(value: string) {
    const date = new Date(`${value}T12:00:00.000Z`);
    return new Intl.DateTimeFormat('en-JM', {
        dateStyle: 'medium',
        timeZone: 'America/Jamaica',
    }).format(date);
}

function ReportTable({
    title,
    headers,
    rows,
    empty,
}: {
    title: string;
    headers: string[];
    rows: { key: string; cells: ReactNode[] }[];
    empty: string;
}) {
    return (
        <section className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
            <div className="border-b px-4 py-3 sm:px-5">
                <h3 className="font-semibold">{title}</h3>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left text-sm">
                    <caption className="sr-only">{title}</caption>
                    <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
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
                                            className="px-4 py-3 align-top tabular-nums"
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
                                    className="px-4 py-8 text-center text-muted-foreground"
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

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
    return (
        <article className="rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
            {detail && <p className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</p>}
        </article>
    );
}

function BarChart({
    title,
    description,
    rows,
    unit,
}: {
    title: string;
    description: string;
    rows: { label: string; value: string }[];
    unit: 'JMD' | 'COUNT';
}) {
    const exact = (value: string) => {
        if (unit === 'COUNT') return /^[0-9]+$/.test(value) ? BigInt(value) : BigInt(0);
        const match = /^(-?)(0|[1-9][0-9]*)\.([0-9]{2})$/.exec(value);
        if (!match) return BigInt(0);
        const amount = BigInt(match[2]!) * BigInt(100) + BigInt(match[3]!);
        return match[1] === '-' ? -amount : amount;
    };
    const maximum = rows.reduce((top, row) => {
        const value = exact(row.value);
        return value > top ? value : top;
    }, BigInt(0));
    return (
        <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
            <div className="mb-4">
                <h3 className="font-semibold">{title}</h3>
                <p className="mt-1 text-xs text-muted-foreground">{description}</p>
            </div>
            {rows.length ? (
                <ol role="img" aria-label={title} className="space-y-3">
                    {rows.slice(0, 10).map((row, index) => (
                        <li key={`${row.label}-${index}`} className="grid gap-1.5">
                            <div className="flex items-center justify-between gap-3 text-xs">
                                <span className="min-w-0 truncate">{row.label}</span>
                                <span className="shrink-0 font-medium tabular-nums">
                                    {unit === 'JMD' ? formatJmd(row.value) : formatCount(row.value)}
                                </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-muted">
                                <span
                                    aria-hidden="true"
                                    className="block h-full rounded-full bg-emerald-700"
                                    style={{
                                        width: `${
                                            maximum > BigInt(0)
                                                ? Number((exact(row.value) * BigInt(100)) / maximum)
                                                : 0
                                        }%`,
                                    }}
                                />
                            </div>
                        </li>
                    ))}
                </ol>
            ) : (
                <p className="rounded-xl bg-muted/70 p-4 text-sm text-muted-foreground">
                    No values are available for this view.
                </p>
            )}
        </section>
    );
}

function TablePagination({
    page,
    pageSize,
    totalItems,
    href,
}: {
    page: number;
    pageSize: number;
    totalItems: number;
    href: (page: number) => string;
}) {
    const totalPages = Math.ceil(totalItems / pageSize);
    if (totalPages <= 1) return null;
    return (
        <nav aria-label="Report table pages" className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
                Page {page} of {totalPages} · {formatCount(totalItems)} rows
            </p>
            <div className="flex gap-2">
                {page > 1 && (
                    <Link
                        href={href(page - 1)}
                        className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm"
                    >
                        <ArrowLeft className="size-4" aria-hidden="true" /> Previous
                    </Link>
                )}
                {page < totalPages && (
                    <Link
                        href={href(page + 1)}
                        className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm"
                    >
                        Next <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                )}
            </div>
        </nav>
    );
}

function ReportError({ message }: { message: string }) {
    return (
        <div
            role="alert"
            className="flex items-start gap-2 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground"
        >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>{message}</p>
        </div>
    );
}

function compareJmd(current: string, previous: string | undefined) {
    if (!previous) return undefined;
    const delta = jmdPeriodDelta(current, previous);
    if (delta === null) return undefined;
    const prefix = delta.startsWith('+') ? '+' : delta.startsWith('-') ? '−' : '';
    const amount = formatJmd(delta.replace(/^[+-]/, ''));
    return `Change vs previous equal-length period: ${prefix}${amount}`;
}

function InventoryReport({
    report,
    page,
    pageSize,
    pageHref,
    organizationId,
    farmId,
}: {
    report: InventoryPerformanceReport;
    page: number;
    pageSize: number;
    pageHref: (page: number) => string;
    organizationId: string;
    farmId: string | null;
}) {
    const summary = report.summary;
    const statusCounts = [
        [
            'Healthy',
            summary.itemCount -
                summary.lowStockItemCount -
                summary.outOfStockItemCount -
                summary.unmonitoredItemCount -
                summary.unavailableStockItemCount,
        ],
        ['Low', summary.lowStockItemCount],
        ['Out of stock', summary.outOfStockItemCount],
        ['Unmonitored', summary.unmonitoredItemCount],
        ['Unavailable', summary.unavailableStockItemCount],
    ];
    return (
        <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
                <Metric
                    label="Inventory items"
                    value={formatCount(summary.itemCount)}
                    detail="Current catalog count"
                />
                <Metric
                    label="Low stock"
                    value={formatCount(summary.lowStockItemCount)}
                    detail="Current threshold status"
                />
                <Metric
                    label="Out of stock"
                    value={formatCount(summary.outOfStockItemCount)}
                    detail="Based on recorded movement history"
                />
            </div>
            <BarChart
                title="Stock status"
                description="Item counts by status; no monetary valuation is inferred."
                rows={statusCounts.map(([label, value]) => ({
                    label: String(label),
                    value: String(value),
                }))}
                unit="COUNT"
            />
            <ReportTable
                title="Inventory by item"
                headers={['Item', 'Category', 'Stock on hand', 'Status', 'Usage · last 30 days']}
                rows={report.rows.map((row) => ({
                    key: row.item.id,
                    cells: [
                        <Link
                            key="item"
                            prefetch={false}
                            className="font-medium text-primary hover:underline"
                            href={applicationHref(
                                '/app/inventory/stock',
                                organizationId,
                                farmId ?? undefined,
                            )}
                        >
                            {row.item.name}{' '}
                            <span className="text-xs text-muted-foreground">({row.item.code})</span>
                        </Link>,
                        row.item.category,
                        row.stockOnHand === null
                            ? 'Unavailable'
                            : `${row.stockOnHand} ${row.item.unit}`,
                        row.stockStatus.replaceAll('_', ' ').toLowerCase(),
                        `${row.usageLast30Days} ${row.item.unit}`,
                    ],
                }))}
                empty="No inventory items are available in this farm."
            />
            <TablePagination
                page={page}
                pageSize={pageSize}
                totalItems={report.pagination.totalItems}
                href={pageHref}
            />
            <p className="text-xs text-muted-foreground">
                Inventory values are current balances; opening ledgers without movement history
                remain unavailable. Historical valuation is not supported.
            </p>
        </div>
    );
}

function FlockReport({
    report,
    page,
    pageSize,
    pageHref,
    organizationId,
    farmId,
    asOfDate,
}: {
    report: FlockPerformanceReport;
    page: number;
    pageSize: number;
    pageHref: (page: number) => string;
    organizationId: string;
    farmId: string | null;
    asOfDate: string;
}) {
    return (
        <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-3">
                <Metric
                    label="Flocks"
                    value={formatCount(report.pagination.totalItems)}
                    detail="Current flock records in this farm"
                />
                <Metric
                    label="Live birds"
                    value={formatCount(
                        report.rows.reduce((sum, row) => sum + row.metrics.liveBirdCount, 0),
                    )}
                    detail="Current visible page; use table pagination for other flocks"
                />
                <Metric
                    label="As-of date"
                    value={dateLabel(asOfDate)}
                    detail="Age and maturity only; ledger totals remain current"
                />
            </div>
            <BarChart
                title="Live birds by flock"
                description="Current population for the visible flocks; bird counts share the same unit."
                rows={report.rows.map((row) => ({
                    label: row.name,
                    value: String(row.metrics.liveBirdCount),
                }))}
                unit="COUNT"
            />
            <ReportTable
                title="Flock performance"
                headers={[
                    'Flock',
                    'Status',
                    'Live birds',
                    'Mortality',
                    'Age',
                    'Maturity',
                    'Cumulative feed use',
                ]}
                rows={report.rows.map((row) => ({
                    key: row.id,
                    cells: [
                        <Link
                            key="flock"
                            prefetch={false}
                            className="font-medium text-primary hover:underline"
                            href={applicationHref(
                                `/app/flocks/${row.id}`,
                                organizationId,
                                farmId ?? undefined,
                            )}
                        >
                            {row.name}{' '}
                            <span className="text-xs text-muted-foreground">({row.code})</span>
                        </Link>,
                        row.isActive ? 'Active' : 'Closed',
                        formatCount(row.metrics.liveBirdCount),
                        `${row.metrics.cumulativeMortality} · ${row.metrics.mortalityPercentage}%`,
                        `${row.metrics.ageDays} days`,
                        row.expectedMaturityDate ? dateLabel(row.expectedMaturityDate) : 'Not set',
                        row.metrics.cumulativeFeedUsage.length
                            ? row.metrics.cumulativeFeedUsage
                                  .map((usage) => `${usage.quantity} ${usage.unit}`)
                                  .join(', ')
                            : 'No recorded usage',
                    ],
                }))}
                empty="No flocks are available in this farm."
            />
            <TablePagination
                page={page}
                pageSize={pageSize}
                totalItems={report.pagination.totalItems}
                href={pageHref}
            />
            <p className="text-xs text-muted-foreground">
                Population, mortality, and feed usage use current ledgers; only age and maturity are
                evaluated as of the selected Jamaica date. Feed quantities remain separated by their
                recorded units.
            </p>
        </div>
    );
}

function SalesReport({
    report,
    previous,
    page,
    pageSize,
    pageHref,
    organizationId,
}: {
    report: SalesPerformanceReport;
    previous: SalesPerformanceReport | null;
    page: number;
    pageSize: number;
    pageHref: (page: number) => string;
    organizationId: string;
}) {
    return (
        <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Metric
                    label="Confirmed orders"
                    value={formatCount(report.summary.confirmedOrderCount)}
                    detail={`${formatCount(report.summary.cancelledOrderCount)} cancellations in period`}
                />
                <Metric
                    label="Confirmed order value"
                    value={formatJmd(report.summary.confirmedOrderValueJmd)}
                    detail={compareJmd(
                        report.summary.confirmedOrderValueJmd,
                        previous?.summary.confirmedOrderValueJmd,
                    )}
                />
                <Metric
                    label="Fulfilled value"
                    value={formatJmd(report.summary.fulfilledValueJmd)}
                    detail={compareJmd(
                        report.summary.fulfilledValueJmd,
                        previous?.summary.fulfilledValueJmd,
                    )}
                />
                <Metric
                    label="Scope"
                    value="Authorized farms"
                    detail="Order and fulfilment value are not revenue."
                />
            </div>
            <BarChart
                title="Confirmed order value by product"
                description="Top visible products; each value uses its source order snapshot."
                rows={report.products.map((row) => ({
                    label: `${row.productName} (${row.unit})`,
                    value: row.confirmedOrderValueJmd,
                }))}
                unit="JMD"
            />
            <ReportTable
                title="Sales by customer"
                headers={[
                    'Customer',
                    'Confirmed orders',
                    'Confirmed order value',
                    'Fulfilled value',
                ]}
                rows={report.customers.map((row) => ({
                    key: row.customerId,
                    cells: [
                        <Link
                            key="customer"
                            prefetch={false}
                            className="font-medium text-primary hover:underline"
                            href={applicationHref(
                                `/app/customers/${row.customerId}`,
                                organizationId,
                            )}
                        >
                            {row.customerName} ({row.customerCode})
                        </Link>,
                        formatCount(row.confirmedOrderCount),
                        formatJmd(row.confirmedOrderValueJmd),
                        formatJmd(row.fulfilledValueJmd),
                    ],
                }))}
                empty="No customer activity matches this period."
            />
            <ReportTable
                title="Sales by product"
                headers={[
                    'Product',
                    'Kind',
                    'Ordered quantity',
                    'Fulfilled quantity',
                    'Order value',
                    'Fulfilled value',
                ]}
                rows={report.products.map((row) => ({
                    key: `${row.productId}-${row.unit}`,
                    cells: [
                        <Link
                            key="product"
                            prefetch={false}
                            className="font-medium text-primary hover:underline"
                            href={applicationHref(
                                `/app/sales-products/${row.productId}`,
                                organizationId,
                            )}
                        >
                            {row.productName} ({row.productCode})
                        </Link>,
                        row.kind,
                        `${row.orderedQuantity} ${row.unit}`,
                        `${row.fulfilledQuantity} ${row.unit}`,
                        formatJmd(row.confirmedOrderValueJmd),
                        formatJmd(row.fulfilledValueJmd),
                    ],
                }))}
                empty="No product activity matches this period."
            />
            <TablePagination
                page={page}
                pageSize={pageSize}
                totalItems={Math.max(
                    report.customerPagination.totalItems,
                    report.productPagination.totalItems,
                )}
                href={pageHref}
            />
            <p className="text-xs text-muted-foreground">
                Confirmed order value is not recognized revenue. Fulfilled value uses posted
                handover quantities and captured unit prices; the two values are not added together.
            </p>
        </div>
    );
}

function FinanceReport({
    report,
    previous,
    page,
    pageSize,
    pageHref,
    organizationId,
}: {
    report: FinancePerformanceReport;
    previous: FinancePerformanceReport | null;
    page: number;
    pageSize: number;
    pageHref: (page: number) => string;
    organizationId: string;
}) {
    const aging = report.summary.aging;
    return (
        <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Metric
                    label="Issued invoice value"
                    value={formatJmd(report.summary.invoicedRevenueJmd)}
                    detail={compareJmd(
                        report.summary.invoicedRevenueJmd,
                        previous?.summary.invoicedRevenueJmd,
                    )}
                />
                <Metric
                    label="Verified receipts"
                    value={formatJmd(report.summary.verifiedReceiptsJmd)}
                    detail={compareJmd(
                        report.summary.verifiedReceiptsJmd,
                        previous?.summary.verifiedReceiptsJmd,
                    )}
                />
                <Metric
                    label="Outstanding"
                    value={formatJmd(report.summary.outstandingJmd)}
                    detail={`${formatCount(report.summary.outstandingInvoiceCount)} invoices as of period end`}
                />
                <Metric
                    label="Overdue"
                    value={formatJmd(report.summary.overdueJmd)}
                    detail={`Aged as of period end; ${formatJmd(report.summary.unappliedVerifiedCashJmd)} unapplied verified cash shown separately`}
                />
            </div>
            <BarChart
                title="Receivables aging"
                description="Outstanding JMD balances by due-date bucket as of the selected period end."
                rows={[
                    { label: 'Current', value: aging.currentJmd },
                    { label: '1–30 days', value: aging.days1To30Jmd },
                    { label: '31–60 days', value: aging.days31To60Jmd },
                    { label: '61–90 days', value: aging.days61To90Jmd },
                    { label: 'Over 90 days', value: aging.over90Jmd },
                ]}
                unit="JMD"
            />
            <ReportTable
                title="Finance by customer"
                headers={[
                    'Customer',
                    'Invoices',
                    'Invoiced',
                    'Verified receipts',
                    'Outstanding',
                    'Overdue',
                ]}
                rows={report.customers.map((row) => ({
                    key: row.customerId,
                    cells: [
                        <Link
                            key="customer"
                            prefetch={false}
                            className="font-medium text-primary hover:underline"
                            href={applicationHref(
                                `/app/receivables/${row.customerId}`,
                                organizationId,
                            )}
                        >
                            {row.customerName} ({row.customerCode})
                        </Link>,
                        formatCount(row.issuedInvoiceCount),
                        formatJmd(row.invoicedRevenueJmd),
                        formatJmd(row.verifiedReceiptsJmd),
                        formatJmd(row.outstandingJmd),
                        formatJmd(row.overdueJmd),
                    ],
                }))}
                empty="No invoice or receipt activity matches this period."
            />
            <TablePagination
                page={page}
                pageSize={pageSize}
                totalItems={report.pagination.totalItems}
                href={pageHref}
            />
            <p className="text-xs text-muted-foreground">
                Invoice issuance is an operational measure, not an accounting revenue-recognition
                assertion. Payment verification, allocations, reversals, and outstanding balances
                remain separate.
            </p>
        </div>
    );
}

function ExpenseReport({
    report,
    previous,
    organizationId,
}: {
    report: ExpensePerformanceReport;
    previous: ExpensePerformanceReport | null;
    organizationId: string;
}) {
    return (
        <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Metric
                    label="Farm-attributed costs"
                    value={formatJmd(report.summary.farmAttributedCostJmd)}
                    detail={compareJmd(
                        report.summary.farmAttributedCostJmd,
                        previous?.summary.farmAttributedCostJmd,
                    )}
                />
                <Metric
                    label="Shared, unallocated"
                    value={formatJmd(report.summary.sharedUnallocatedCostJmd)}
                    detail={compareJmd(
                        report.summary.sharedUnallocatedCostJmd,
                        previous?.summary.sharedUnallocatedCostJmd,
                    )}
                />
                <Metric
                    label="Posted expense count"
                    value={formatCount(report.summary.postedExpenseCount)}
                    detail="Posted expenses only"
                />
                <Metric
                    label="Recorded payment events"
                    value={formatJmd(report.summary.recordedCashPaymentsJmd)}
                    detail={`${formatJmd(report.summary.undatedCashPaymentsJmd)} undated; payments do not change posted cost`}
                />
            </div>
            <BarChart
                title="Posted costs by category"
                description="Category totals include farm and shared attribution. Shared costs remain unallocated."
                rows={report.byCategory.map((row) => ({
                    label: row.categoryName,
                    value: row.amountJmd,
                }))}
                unit="JMD"
            />
            <div className="grid gap-5 xl:grid-cols-2">
                <ReportTable
                    title="Costs by category"
                    headers={['Category', 'Posted cost']}
                    rows={report.byCategory.map((row) => ({
                        key: row.categoryId,
                        cells: [row.categoryName, formatJmd(row.amountJmd)],
                    }))}
                    empty="No posted costs match this period."
                />
                <ReportTable
                    title="Farm-attributed costs"
                    headers={['Farm', 'Posted cost']}
                    rows={report.byFarm.map((row) => ({
                        key: row.farmId,
                        cells: [
                            <Link
                                key="farm"
                                prefetch={false}
                                className="font-medium text-primary hover:underline"
                                href={applicationHref(
                                    '/app/expenses/summary',
                                    organizationId,
                                    row.farmId,
                                )}
                            >
                                {row.farmName}
                            </Link>,
                            formatJmd(row.amountJmd),
                        ],
                    }))}
                    empty="No farm-attributed costs match this period."
                />
            </div>
            <p className="text-xs text-muted-foreground">
                Purchase cost is recognized once at purchase. Shared costs are not distributed among
                farms. Recorded expense payments are shown separately and are not added to cost.
            </p>
        </div>
    );
}

function DeliveryReport({
    report,
    previous,
    organizationId,
    farmId,
}: {
    report: DeliveryPerformanceReport;
    previous: DeliveryPerformanceReport | null;
    organizationId: string;
    farmId: string;
}) {
    const summary = report.summary;
    const maximum = report.byScheduledDate.reduce((top, point) => {
        const runs = BigInt(point.runCount);
        const completed = BigInt(point.completedRunCount);
        const peak = runs > completed ? runs : completed;
        return peak > top ? peak : top;
    }, BigInt(0));
    return (
        <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Metric
                    label="Runs"
                    value={formatCount(summary.runCount)}
                    detail="Scheduled in selected period"
                />
                <Metric
                    label="Completed runs"
                    value={formatCount(summary.completedRunCount)}
                    detail={`${formatCount(summary.partiallyCompletedRunCount)} partial · ${formatCount(summary.failedRunCount)} failed`}
                />
                <Metric
                    label="Completed stops"
                    value={formatCount(summary.completedStopCount)}
                    detail={`${formatCount(summary.partiallyCompletedStopCount)} partial · ${formatCount(summary.failedStopCount)} failed`}
                />
                <Metric
                    label="On-time completion"
                    value={
                        summary.onTimeCompletionRate.value === null
                            ? 'Unavailable'
                            : `${summary.onTimeCompletionRate.value}%`
                    }
                    detail={`${formatCount(summary.onTimeEligibleStopCount)} timestamped completed stops`}
                />
            </div>
            <p className="-mt-3 text-xs text-muted-foreground">
                Linked posted run costs: {formatJmd(summary.attributedPostedRunCostsJmd)} ·{' '}
                {compareJmd(
                    summary.attributedPostedRunCostsJmd,
                    previous?.summary.attributedPostedRunCostsJmd,
                ) ?? 'No previous period comparison available'}
            </p>
            <div className="rounded-2xl border border-border/80 bg-card p-5 shadow-sm">
                <h3 className="font-semibold">Scheduled delivery trend</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                    Run counts and completions use separate run-level and stop-level denominators.
                </p>
                <div className="mt-4 overflow-x-auto">
                    <div className="flex min-h-40 min-w-max items-end gap-2 border-b pb-2">
                        {report.byScheduledDate.map((row) => {
                            return (
                                <div
                                    key={row.scheduledDate}
                                    className="flex w-10 flex-col items-center gap-1"
                                    title={`${row.scheduledDate}: ${row.runCount} runs, ${row.completedRunCount} completed`}
                                >
                                    <span className="flex h-32 w-full items-end justify-center gap-1">
                                        <span
                                            aria-hidden="true"
                                            className="w-3 rounded-t bg-emerald-700"
                                            style={{
                                                height: `${Math.max(2, trendBarPercent(row.runCount, maximum))}%`,
                                            }}
                                        />
                                        <span
                                            aria-hidden="true"
                                            className="w-3 rounded-t bg-lime-500"
                                            style={{
                                                height: `${Math.max(2, trendBarPercent(row.completedRunCount, maximum))}%`,
                                            }}
                                        />
                                    </span>
                                    <time
                                        dateTime={row.scheduledDate}
                                        className="text-[10px] text-muted-foreground"
                                    >
                                        {row.scheduledDate.slice(5)}
                                    </time>
                                    <span className="sr-only">
                                        {row.runCount} runs; {row.completedRunCount} completed runs
                                    </span>
                                </div>
                            );
                        })}
                    </div>
                </div>
                {!report.byScheduledDate.length && (
                    <p className="mt-4 text-sm text-muted-foreground">
                        No runs were scheduled in this period.
                    </p>
                )}
                <div className="mt-3 flex gap-4 text-xs text-muted-foreground">
                    <span>■ Runs</span>
                    <span>■ Completed runs</span>
                </div>
            </div>
            <ReportTable
                title="Linked posted delivery costs by run"
                headers={['Scheduled date', 'Posted cost', 'Run']}
                rows={report.costsByRun.map((row) => ({
                    key: row.deliveryRunId,
                    cells: [
                        dateLabel(row.scheduledDate),
                        formatJmd(row.amountJmd),
                        <Link
                            key="run"
                            prefetch={false}
                            className="font-medium text-primary hover:underline"
                            href={applicationHref(
                                `/app/delivery-runs/${row.deliveryRunId}`,
                                organizationId,
                                farmId,
                            )}
                        >
                            <FileBarChart className="mr-1 inline size-4" aria-hidden="true" />
                            Open run
                        </Link>,
                    ],
                }))}
                empty="No linked posted farm costs are associated with runs in this period."
            />
            <p className="text-xs text-muted-foreground">
                Delivery costs are linked posted farm expenses and are included in the expense
                report. Do not add both views together. Dates use the Jamaica scheduled calendar
                date.
            </p>
        </div>
    );
}

export function ReportWorkspace({
    options,
    selected,
    result,
    organizationId,
    farmId,
    period,
    asOfDate,
    page,
    pageSize,
    filtersInvalid,
}: {
    options: ReportOption[];
    selected: ReportType | null;
    result: WorkspaceReportResult | null;
    organizationId: string;
    farmId: string | null;
    period: Period;
    asOfDate: string | null;
    page: number;
    pageSize: number;
    filtersInvalid: boolean;
}) {
    const currentOption = options.find((option) => option.type === selected);
    const baseHref = applicationHref('/app/reports', organizationId, farmId ?? undefined);
    const hrefFor = (params: Record<string, string | number | undefined>) => {
        const query = new URLSearchParams();
        for (const [key, value] of Object.entries(params))
            if (value !== undefined) query.set(key, String(value));
        return `${baseHref}${baseHref.includes('?') ? '&' : '?'}${query}`;
    };
    const paginationHref = (nextPage: number) =>
        hrefFor({
            report: selected ?? undefined,
            fromDate: period?.fromDate,
            toDate: period?.toDate,
            asOfDate: asOfDate ?? undefined,
            page: nextPage,
            pageSize,
        });

    return (
        <div className="space-y-6">
            <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-sm font-medium text-primary">REPORTING</p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight">
                        Detailed reporting workspace
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Verified source reports with explicit date, unit, and cost semantics.
                    </p>
                </div>
                {selected && period && (
                    <p className="text-sm text-muted-foreground">
                        {dateLabel(period.fromDate)} – {dateLabel(period.toDate)} · Jamaica
                    </p>
                )}
            </header>

            {selected &&
                result?.type === selected &&
                result.current.status === 'ready' &&
                !filtersInvalid &&
                !currentOption?.unavailableReason && (
                    <div className="flex justify-end">
                        <a
                            href={workspaceExportHref({
                                type: selected,
                                organizationId,
                                farmId,
                                page,
                                pageSize,
                                period,
                                asOfDate,
                            })}
                            className="inline-flex h-10 items-center gap-2 rounded-lg border bg-card px-4 text-sm font-semibold hover:bg-muted"
                        >
                            <Download className="size-4" aria-hidden="true" />
                            Download CSV
                        </a>
                    </div>
                )}

            <nav
                aria-label="Report navigation"
                className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3"
            >
                {options.map((option) => {
                    const href = hrefFor({
                        report: option.type,
                        fromDate: period?.fromDate,
                        toDate: period?.toDate,
                        asOfDate: option.type === 'flocks' ? (asOfDate ?? undefined) : undefined,
                    });
                    return option.unavailableReason ? (
                        <div
                            key={option.type}
                            aria-disabled="true"
                            className="rounded-xl border border-dashed bg-muted/50 p-4 text-muted-foreground"
                        >
                            <p className="text-sm font-semibold">{option.label}</p>
                            <p className="mt-1 text-xs">{option.unavailableReason}</p>
                        </div>
                    ) : (
                        <Link
                            key={option.type}
                            prefetch={false}
                            href={href}
                            aria-current={selected === option.type ? 'page' : undefined}
                            className={`rounded-xl border p-4 transition hover:border-primary/50 hover:bg-card ${selected === option.type ? 'border-primary bg-card shadow-sm' : 'bg-muted/50'}`}
                        >
                            <p className="text-sm font-semibold">{option.label}</p>
                            <p className="mt-1 text-xs leading-5 text-muted-foreground">
                                {option.description}
                            </p>
                        </Link>
                    );
                })}
            </nav>

            {selected && (
                <form
                    method="get"
                    action="/app/reports"
                    aria-label="Report filters"
                    className="grid gap-3 rounded-2xl border border-border/80 bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
                >
                    <input type="hidden" name="organization" value={organizationId} />
                    <input type="hidden" name="report" value={selected} />
                    {farmId && <input type="hidden" name="farm" value={farmId} />}
                    {period ? (
                        <>
                            <label className="grid gap-1.5 text-sm font-medium">
                                From date (Jamaica)
                                <input
                                    type="date"
                                    name="fromDate"
                                    required
                                    defaultValue={period.fromDate}
                                    className="h-10 rounded-lg border border-input bg-background px-3"
                                />
                            </label>
                            <label className="grid gap-1.5 text-sm font-medium">
                                To date (Jamaica)
                                <input
                                    type="date"
                                    name="toDate"
                                    required
                                    defaultValue={period.toDate}
                                    className="h-10 rounded-lg border border-input bg-background px-3"
                                />
                            </label>
                        </>
                    ) : selected === 'flocks' && asOfDate ? (
                        <label className="grid gap-1.5 text-sm font-medium">
                            Age/maturity as-of date (Jamaica)
                            <input
                                type="date"
                                name="asOfDate"
                                required
                                defaultValue={asOfDate}
                                className="h-10 rounded-lg border border-input bg-background px-3"
                            />
                        </label>
                    ) : (
                        <p className="self-center text-sm text-muted-foreground">
                            Current-state report; historical comparison is unavailable.
                        </p>
                    )}
                    <label className="grid gap-1.5 text-sm font-medium">
                        Rows per page
                        <select
                            name="pageSize"
                            defaultValue={String(pageSize)}
                            className="h-10 rounded-lg border border-input bg-background px-3"
                        >
                            {[10, 20, 50, 100].map((size) => (
                                <option key={size} value={size}>
                                    {size}
                                </option>
                            ))}
                        </select>
                    </label>
                    <input type="hidden" name="page" value="1" />
                    <div className="flex items-end">
                        <button
                            type="submit"
                            className="h-10 w-full rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground hover:opacity-90"
                        >
                            Apply filters
                        </button>
                    </div>
                </form>
            )}

            {!options.length ? (
                <ReportError message="No reporting sections are available with your current permissions." />
            ) : selected === null ? (
                <ReportError message="Choose an available report above. If a report needs a farm, select an accessible farm from the workspace navigation." />
            ) : currentOption?.unavailableReason ? (
                <ReportError message={currentOption.unavailableReason} />
            ) : filtersInvalid ? (
                <ReportError message="Check the date range, as-of date, or page number. Periods must be valid Jamaica calendar dates no longer than 366 days." />
            ) : result && result.current.status === 'unavailable' ? (
                <ReportError message={result.current.message} />
            ) : result && result.current.status === 'ready' && result.type === 'inventory' ? (
                <InventoryReport
                    report={result.current.value}
                    page={page}
                    pageSize={pageSize}
                    pageHref={paginationHref}
                    organizationId={organizationId}
                    farmId={farmId}
                />
            ) : result && result.current.status === 'ready' && result.type === 'flocks' ? (
                <FlockReport
                    report={result.current.value}
                    page={page}
                    pageSize={pageSize}
                    pageHref={paginationHref}
                    organizationId={organizationId}
                    farmId={farmId}
                    asOfDate={asOfDate ?? ''}
                />
            ) : result && result.current.status === 'ready' && result.type === 'sales' ? (
                <SalesReport
                    report={result.current.value}
                    previous={result.previous.status === 'ready' ? result.previous.value : null}
                    page={page}
                    pageSize={pageSize}
                    pageHref={paginationHref}
                    organizationId={organizationId}
                />
            ) : result && result.current.status === 'ready' && result.type === 'finance' ? (
                <FinanceReport
                    report={result.current.value}
                    previous={result.previous.status === 'ready' ? result.previous.value : null}
                    page={page}
                    pageSize={pageSize}
                    pageHref={paginationHref}
                    organizationId={organizationId}
                />
            ) : result && result.current.status === 'ready' && result.type === 'expenses' ? (
                <ExpenseReport
                    report={result.current.value}
                    previous={result.previous.status === 'ready' ? result.previous.value : null}
                    organizationId={organizationId}
                />
            ) : result &&
              result.current.status === 'ready' &&
              result.type === 'delivery' &&
              farmId ? (
                <DeliveryReport
                    report={result.current.value}
                    previous={result.previous.status === 'ready' ? result.previous.value : null}
                    organizationId={organizationId}
                    farmId={farmId}
                />
            ) : null}
        </div>
    );
}
