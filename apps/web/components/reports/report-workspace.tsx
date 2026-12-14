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
                Page {page} of {totalPages} Â· {formatCount(totalItems)} rows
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
    const prefix = delta.startsWith('+') ? '+' : delta.startsWith('-') ? 'âˆ’' : '';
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
                headers={['Item', 'Category', 'Stock on hand', 'Status', 'Usage Â· last 30 days']}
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
                        `${row.metrics.cumulativeMortality} Â· ${row.metrics.mortalityPercentage}%`,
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
-½Óí¢G§²ÚîÆ­yÐ                                 required:
                                                    [
                                                        currency,
                                                        cashBasis,
                                                        integrityStatus,
                                                        summary,
                                                        customers,
                                                        pagination,
                                                    ]
                                                properties:
                                                    currency: { type: string, const: JMD }
                                                    cashBasis:
                                                        {
                                                            type: string,
                                                            const: PAYMENT_VERIFICATION_TIMESTAMP,
                                                        }
                                                    integrityStatus:
                                                        {
                                                            type: string,
                                                            const: HISTORICAL_PREFLIGHT_PENDING,
                                                        }
                                                    summary:
                                                        type: object
                                                        required:
                                                            [
                                                                issuedInvoiceCount,
                                                                invoicedRevenueJmd,
                                                                verifiedReceiptCount,
                                                                verifiedReceiptsJmd,
                                                                reversedPaymentCount,
                                                                reversedPaymentsJmd,
                                                                netCashMovementJmd,
                                                                outstandingInvoiceCount,
                                                                outstandingJmd,
                                                                overdueJmd,
                                                                overAllocatedInvoiceCount,
                                                                overAllocatedJmd,
                                                                unappliedVerifiedCashJmd,
                                                                aging,
                                                            ]
                                                        properties:
                                                            issuedInvoiceCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            invoicedRevenueJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            verifiedReceiptCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            verifiedReceiptsJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            reversedPaymentCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            reversedPaymentsJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            netCashMovementJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            outstandingInvoiceCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            outstandingJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            overdueJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            overAllocatedInvoiceCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            overAllocatedJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            unappliedVerifiedCashJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            aging:
                                                                $ref: '#/components/schemas/FinanceAging'
                                                    customers:
                                                        type: array
                                                        items:
                                                            $ref: '#/components/schemas/FinanceCustomer'
                                                    pagination:
                                                        {
                                                            $ref: '#/components/schemas/PaginationMeta',
                                                        }
                                            metadata:
                                                $ref: '#/components/schemas/ReportMetadata'
                '400': { description: Invalid query. }
                '401': { description: Authentication required. }
                '403':
                    {
                        description: 'Active membership and invoice, payment, and receivable read permissions are required.',
                    }
                '404': { description: "Organization not found in the caller's scope." }
    /organizations/{organizationId}/reports/expenses:
        parameters:
            - name: organizationId
              in: path
              required: true
              schema: { type: string, format: uuid }
        get:
            operationId: getOrganizationExpensePerformanceReport
            summary: Expense and profitability report
            description: Read-only posted expense report. Purchase expenses are recognized on occurredOn; expense payments are reported separately by supplied paymentDate, with undated payments isolated. Shared costs remain unallocated. Flock dollar cost and profitability are unavailable because no approved allocation or comparable revenue recognition basis exists. Current lifecycle state is used; historical reconstruction remains pending.
            parameters:
                - name: fromDate
                  in: query
                  required: false
                  schema: { type: string, format: date }
                - name: toDate
                  in: query
                  required: false
                  schema: { type: string, format: date }
                - name: asOfDate
                  in: query
                  required: false
                  schema: { type: string, format: date }
                - name: page
                  in: query
                  required: false
                  schema: { type: integer, minimum: 1, default: 1 }
                - name: pageSize
                  in: query
                  required: false
                  schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
            responses:
                '200':
                    description: Exact JMD posted expense costs, farm/category breakdowns, distinct net payment events, and explicit unavailable profitability metrics.
                    content:
                        application/json:
                            schema:
                                type: object
                                required: [data]
                                properties:
                                    data:
                                        type: object
                                        required: [report, metadata]
                                        properties:
                                            report:
                                                type: object
                                                required:
                                                    [
                                                        currency,
                                                        costRecognition,
                                                        paymentBasis,
                                                        integrityStatus,
                                                        summary,
                                                        byCategory,
                                                        byFarm,
                                                    ]
                                                properties:
                                                    currency: { type: string, const: JMD }
                                                    costRecognition:
                                                        {
                                                            type: string,
                                                            const: POSTED_EXPENSE_OCCURRENCE_DATE,
                                                        }
                                                    paymentBasis:
                                                        {
                                                            type: string,
                                                            const: RECORDED_EXPENSE_PAYMENT_EVENTS,
                                                        }
                                                    integrityStatus:
                                                        {
                                                            type: string,
                                                            const: HISTORICAL_PREFLIGHT_PENDING,
                                                        }
                                                    summary:
                                                        type: object
                                                        required:
                                                            [
                                                                postedExpenseCount,
                                                                recognizedCostJmd,
                                                                farmAttributedCostJmd,
                                                                sharedUnallocatedCostJmd,
                                                                recordedCashPaymentsJmd,
                                                                undatedCashPaymentsJmd,
                                                                flockAttributedCost,
                                                                profitability,
                                                            ]
                                                        properties:
                                                            postedExpenseCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            recognizedCostJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            farmAttributedCostJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            sharedUnallocatedCostJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            recordedCashPaymentsJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            undatedCashPaymentsJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                            flockAttributedCost:
                                                                {
                                                                    type: object,
                                                                    description: Always unavailable because provenance does not allocate JMD cost to flocks.,
                                                                }
                                                            profitability:
                                                                {
                                                                    type: object,
                                                                    description: Always unavailable because comparable approved revenue recognition is not established.,
                                                                }
                                                    byCategory:
                                                        { type: array, items: { type: object } }
                                                    byFarm: { type: array, items: { type: object } }
                                            metadata:
                                                { $ref: '#/components/schemas/ReportMetadata' }
                '400': { description: Invalid query. }
                '401': { description: Authentication required. }
                '403':
                    {
                        description: Active membership plus expense-read and all-farm access are required.,
                    }
                '404': { description: "Organization not found in the caller's scope." }
    /organizations/{organizationId}/farms/{farmId}/reports/delivery:
        parameters: *farmParameters
        get:
            operationId: getFarmDeliveryPerformanceReport
            summary: Delivery performance report
            description: Current delivery and stop outcomes by scheduled date for the authorized farm. On-time completed-stop denominator excludes partial and failed stops. Posted linked expense costs are grouped independently by expense occurredOn; shared-unallocated costs are excluded. Historical lifecycle reconstruction is unsupported.
            parameters:
                - name: fromDate
                  in: query
                  required: false
                  schema: { type: string, format: date }
                - name: toDate
                  in: query
                  required: false
                  schema: { type: string, format: date }
                - name: asOfDate
                  in: query
                  required: false
                  schema: { type: string, format: date }
                - name: page
                  in: query
                  required: false
                  schema: { type: integer, minimum: 1, default: 1 }
                - name: pageSize
                  in: query
                  required: false
                  schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
            responses:
                '200':
                    description: Run and stop outcome counts, on-time rate, and exact linked posted expense costs from a consistent farm-scoped snapshot.
                    content:
                        application/json:
                            schema:
                                type: object
                                required: [data]
                                properties:
                                    data:
                                        type: object
                                        required: [report, metadata]
                                        properties:
                                            report:
                                                type: object
                                                required:
                                                    [
                                                        farmScope,
                                                        currency,
                                                        integrityStatus,
                                                        summary,
                                                        byScheduledDate,
                                                        costsByOccurredDate,
                                                        costsByRun,
                                                    ]
                                                properties:
                                                    farmScope:
                                                        { type: string, const: AUTHORIZED_FARM }
                                                    currency: { type: string, const: JMD }
                                                    integrityStatus:
                                                        {
                                                            type: string,
                                                            const: HISTORICAL_PREFLIGHT_PENDING,
                                                        }
                                                    summary:
                                                        type: object
                                                        required:
                                                            [
                                                                runCount,
                                                                plannedRunCount,
                                                                readyRunCount,
                                                                inTransitRunCount,
                                                                completedRunCount,
                                                                partiallyCompletedRunCount,
                                                                failedRunCount,
                                                                cancelledRunCount,
                                                                terminalRunCount,
                                                                stopCount,
                                                                completedStopCount,
                                                                partiallyCompletedStopCount,
                                                                failedStopCount,
                                                                onTimeEligibleStopCount,
                                                                onTimeCompletionRate,
                                                                attributedPostedRunCostsJmd,
                                                            ]
                                                        properties:
                                                            runCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            terminalRunCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            stopCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            completedStopCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            partiallyCompletedStopCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            failedStopCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            onTimeEligibleStopCount:
                                                                {
                                                                    type: string,
                                                                    pattern: '^[0-9]+$',
                                                                }
                                                            onTimeCompletionRate:
                                                                {
                                                                    type: object,
                                                                    description: 'Percent of completed stops with completion timestamps, completed by their scheduled local date/time; unavailable if there are no eligible completed stops.',
                                                                }
                                                            attributedPostedRunCostsJmd:
                                                                {
                                                                    type: string,
                                                                    pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$',
                                                                }
                                                    byScheduledDate:
                                                        { type: array, items: { type: object } }
                                                    costsByOccurredDate:
                                                        { type: array, items: { type: object } }
                                                    costsByRun:
                                                        { type: array, items: { type: object } }
                                            metadata:
                                                { $ref: '#/components/schemas/ReportMetadata' }
                '400': { description: Invalid query. }
                '401': { description: Authentication required. }
                '403':
                    {
                        description: 'Active membership, authorized farm access, delivery read, and expense read permissions are required.',
                    }
                '404': { description: Organization or farm not found in the caller's scope. }
    /organizations/{organizationId}/farms/{farmId}/reports/flocks:
        parameters: *farmParameters
        get:
            operationId: getFarmFlockPerformanceReport
            summary: Flock performance report
            parameters:
                - name: ageAndMaturityAsOfDate
                  in: query
                  required: false
                  description: Jamaica calendar date used for age and maturity only. Mortality, fulfilled birds, and feed remain current cumulative ledger totals.
                  schema: { type: string, format: date }
                - name: page
                  in: query
                  required: false
                  schema: { type: integer, minimum: 1, default: 1 }
                - name: pageSize
                  in: query
                  required: false
                  schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
            responses:
                '200':
                    description: Current cumulative flock metrics from mortality, fulfilment, and feed ledgers.
                    content:
                        application/json:
                            schema:
                                type: object
                                required: [data]
                                properties:
                                    data:
                                        type: object
                                        required: [report, metadata]
                                        properties:
                                            report:
                                                type: object
                                                description: Paginated current flock rows and performance metrics.
                                            metadata:
                                                $ref: '#/components/schemas/ReportMetadata'
                '400': { description: Invalid query. }
                '401': { description: Authentication required. }
                '403': { description: Active membership or assigned farm access required. }
                '404': { description: Organization or farm not found in the caller's scope. }
    /organizations/{organizationId}/reports/sales/export.csv:
        parameters:
            - {
                  name: organizationId,
                  in: path,
                  required: true,
                  schema: { type: string, format: uuid },
              }
        get:
            operationId: exportOrganizationSalesPerformanceReportCsv
            summary: Export the sales and customer performance report as CSV
            description: Exports the same filtered report and current customer/product pages as the JSON report. JMD decimals remain strings; the CSV includes Jamaica date and currency metadata and spreadsheet formula protection.
            parameters:
                - { $ref: '#/components/parameters/FromDate' }
                - { $ref: '#/components/parameters/ToDate' }
                - { $ref: '#/components/parameters/AsOfDate' }
                - { $ref: '#/components/parameters/Page' }
                - { $ref: '#/components/parameters/PageSize' }
            responses:
                '200': { $ref: '#/components/responses/ReportCsv' }
                '400': { description: Invalid query or date range. }
                '401': { description: Authentication required. }
                '403':
                    {
                        description: Active membership and order-read plus fulfilment-read permissions required.,
                    }
                '404': { description: Organization not found in the caller's scope. }
                '413': { description: The CSV exceeds the fixed record or 2 MB response limit. }
    /organizations/{organizationId}/reports/finance/export.csv:
        parameters:
            - {
                  name: organizationId,
                  in: path,
                  required: true,
                  schema: { type: string, format: uuid },
              }
        get:
            operationId: exportOrganizationFinancePerformanceReportCsv
            summary: Export the finance and receivables report as CSV
            description: Exports the same filtered finance report and current customer page as the JSON report. JMD decimals remain exact text, with Jamaica date and currency metadata and spreadsheet formula protection.
            parameters:
                - { $ref: '#/components/parameters/FromDate' }
                - { $ref: '#/components/parameters/ToDate' }
                - { $ref: '#/components/parameters/AsOfDate' }
                - { $ref: '#/components/parameters/Page' }
                - { $ref: '#/components/parameters/PageSize' }
            responses:
                '200': { $ref: '#/components/responses/ReportCsv' }
                '400': { description: Invalid query or date range. }
                '401': { description: Authentication required. }
                '403':
                    {
                        description: 'Active membership and invoice, payment, and receivable read permissions required.',
                    }
                '404': { description: Organization not found in the caller's scope. }
                '413': { description: The CSV exceeds the fixed record or 2 MB response limit. }
    /organizations/{organizationId}/reports/expenses/export.csv:
        parameters:
            - {
                  name: organizationId,
                  in: path,
                  required: true,
                  schema: { type: string, format: uuid },
              }
        get:
            operationId: exportOrganizationExpensePerformanceReportCsv
            summary: Export the expense performance report as CSV
            description: Exports the same filtered expense report and category/farm breakdowns as the JSON report. Organization-wide farm costs require expense-read and all-farm access. Shared costs remain unallocated, JMD decimals remain exact text, and cash payments remain separate from recognized cost.
            parameters:
                - { $ref: '#/components/parameters/FromDate' }
                - { $ref: '#/components/parameters/ToDate' }
                - { $ref: '#/components/parameters/AsOfDate' }
                - { $ref: '#/components/parameters/Page' }
                - { $ref: '#/components/parameters/PageSize' }
            responses:
                '200': { $ref: '#/components/responses/ReportCsv' }
                '400': { description: Invalid query or date range. }
                '401': { description: Authentication required. }
                '403':
                    {
                        description: Active membership plus expense-read and all-farm access required.,
                    }
                '404': { description: Organization not found in the caller's scope. }
                '413': { description: The CSV exceeds the fixed record or 2 MB response limit. }
    /organizations/{organizationId}/farms/{farmId}/reports/inventory/export.csv:
        parameters: *farmParameters
        get:
            operationId: exportFarmInventoryPerformanceReportCsv
            summary: Export the inventory performance report as CSV
            description: Exports the current authorized farm inventory report page. Historical valuation is not inferred. The CSV includes Jamaica date and unit metadata and spreadsheet formula protection.
            parameters:
                - { $ref: '#/components/parameters/Page' }
                - { $ref: '#/components/parameters/PageSize' }
            responses:
                '200': { $ref: '#/components/responses/ReportCsv' }
                '400': { description: Invalid pagination. }
                '401': { description: Authentication required. }
                '403':
                    { description: Inventory-read permission and authorized farm access required. }
                '404': { description: Organization or farm not found in the caller's scope. }
                '413': { description: The CSV exceeds the fixed record or 2 MB response limit. }
    /organizations/{organizationId}/farms/{farmId}/reports/flocks/export.csv:
        parameters: *farmParameters
        get:
            operationId: exportFarmFlockPerformanceReportCsv
            summary: Export the flock performance report as CSV
            description: Exports the current authorized farm flock page. The optional Jamaica as-of date applies to age and maturity only; cumulative ledger totals remain current. The CSV includes unit/date metadata and spreadsheet formula protection.
            parameters:
                - {
                      name: ageAndMaturityAsOfDate,
                      in: query,
                      required: false,
                      schema: { type: string, format: date },
                  }
                - { $ref: '#/components/parameters/Page' }
                - { $ref: '#/components/parameters/PageSize' }
            responses:
                '200': { $ref: '#/components/responses/ReportCsv' }
                '400': { description: Invalid query. }
                '401': { description: Authentication required. }
                '403': { description: Flock-read permission and authorized farm access required. }
                '404': { description: Organization or farm not found in the caller's scope. }
                '413': { description: The CSV exceeds the fixed record or 2 MB response limit. }
    /organizations/{organizationId}/farms/{farmId}/reports/delivery/export.csv:
        parameters: *farmParameters
        get:
            operationId: exportFarmDeliveryPerformanceReportCsv
            summary: Export the delivery performance report as CSV
            description: Exports the scheduled-date filtered report and linked posted run costs from the authorized farm report endpoint. Costs remain part of the expense report and must not be added twice. JMD decimals remain exact text.
            parameters:
                - { $ref: '#/components/parameters/FromDate' }
                - { $ref: '#/components/parameters/ToDate' }
                - { $ref: '#/components/parameters/AsOfDate' }
                - { $ref: '#/components/parameters/Page' }
                - { $ref: '#/components/parameters/PageSize' }
            responses:
                '200': { $ref: '#/components/responses/ReportCsv' }
                '400': { description: Invalid query or date range. }
                '401': { description: Authentication required. }
                '403':
                    {
                        description: Delivery-directory and expense-read permissions plus authorized farm access required.,
                    }
                '404': { description: Organization or farm not found in the caller's scope. }
                '413': { description: The CSV exceeds the fixed record or 2 MB response limit. }
components:
    securitySchemes:
        bearerAuth:
            type: http
            scheme: bearer
    parameters:
        FromDate:
            name: fromDate
            in: query
            required: false
            schema: { type: string, format: date }
        ToDate:
            name: toDate
            in: query
            required: false
            schema: { type: string, format: date }
        AsOfDate:
            name: asOfDate
            in: query
            required: false
            schema: { type: string, format: date }
        Page:
            name: page
            in: query
            required: false
            schema: { type: integer, minimum: 1, default: 1 }
        PageSize:
            name: pageSize
            in: query
            required: false
            schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
    responses:
        ReportCsv:
            description: Bounded CSV containing report metadata and values from the same authorized JSON report data and filters. Exact numeric text is retained; formula-leading text is escaped.
            headers:
                Content-Disposition:
                    schema: { type: string }
            content:
                text/csv:
                    schema: { type: string, format: binary }
    schemas:
        PaginationMeta:
            type: object
            required: [page, pageSize, totalItems, totalPages]
            properties:
                page: { type: integer, minimum: 1 }
                pageSize: { type: integer, minimum: 1, maximum: 100 }
                totalItems: { type: integer, minimum: 0 }
                totalPages: { type: integer, minimum: 0 }
        ReportMetadata:
            type: object
            required:
                [
                    generatedAt,
                    timeZone,
                    dateMode,
                    period,
                    asOfDate,
                    farmId,
                    timeGrain,
                    dimensions,
                    consistentSnapshot,
                ]
            properties:
                generatedAt: { type: string, format: date-time }
                timeZone: { type: string, const: America/Jamaica }
                dateMode: { type: string, enum: [CURRENT_STATE, PERIOD, AS_OF_DATE] }
                period: { type: [object, 'null'] }
                asOfDate: { type: [string, 'null'], format: date }
                farmId: { type: [string, 'null'], format: uuid }
                timeGrain: { type: [string, 'null'], enum: [DAY, WEEK, MONTH, null] }
                dimensions: { type: array, items: { type: string } }
                consistentSnapshot: { type: boolean, const: true }
        FinanceAging:
            type: object
            required: [currentJmd, days1To30Jmd, days31To60Jmd, days61To90Jmd, over90Jmd]
            properties:
                currentJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                days1To30Jmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                days31To60Jmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                days61To90Jmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                over90Jmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
        FinanceCustomer:
            type: object
            required:
                [
                    customerId,
                    customerCode,
                    customerName,
                    issuedInvoiceCount,
                    invoicedRevenueJmd,
                    verifiedReceiptsJmd,
                    reversedPaymentsJmd,
                    netCashMovementJmd,
                    outstandingInvoiceCount,
                    outstandingJmd,
                    overdueJmd,
                    overAllocatedJmd,
                    unappliedVerifiedCashJmd,
                    aging,
                ]
            properties:
                customerId: { type: string, format: uuid }
                customerCode: { type: string }
                customerName: { type: string }
                issuedInvoiceCount: { type: string, pattern: '^[0-9]+$' }
                invoicedRevenueJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                verifiedReceiptsJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                reversedPaymentsJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                netCashMovementJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                outstandingInvoiceCount: { type: string, pattern: '^[0-9]+$' }
                outstandingJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                overdueJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                overAllocatedJmd: { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                unappliedVerifiedCashJmd:
                    { type: string, pattern: '^-?(?:0|[1-9][0-9]*)\\.[0-9]{2}$' }
                aging: { $ref: '#/components/schemas/FinanceAging' }
