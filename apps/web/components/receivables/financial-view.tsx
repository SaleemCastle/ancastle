import { Fragment, type ReactNode } from 'react';
import Link from 'next/link';
import type { ReceivableAging } from '@ancastle/types';
import { buttonVariants } from '@/components/ui/button';
import { formatJmdAmount } from '@/lib/management/finance';
import { agingBuckets } from '@/lib/management/receivables';

export const financeInput =
    'h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm';
export const financePanel = 'space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5';

export function FinancialAmount({ amount }: { amount: string }) {
    const groups = formatJmdAmount(amount).split(',');
    return (
        <span className="tabular-nums">
            {groups.map((group, index) => (
                <Fragment key={index}>
                    <span className="whitespace-nowrap">
                        {group}
                        {index < groups.length - 1 && ','}
                    </span>
                    {index < groups.length - 1 && <wbr />}
                </Fragment>
            ))}
        </span>
    );
}

export function FinancialMetrics({
    label,
    values,
}: {
    label: string;
    values: { label: string; amount: string; note?: string }[];
}) {
    return (
        <dl
            aria-label={label}
            className={'grid gap-3 sm:grid-cols-2' + (values.length > 2 ? ' xl:grid-cols-3' : '')}
        >
            {values.map((item) => (
                <div
                    key={item.label}
                    className="min-w-0 rounded-2xl border border-border bg-card p-4"
                >
                    <dt className="text-sm text-muted-foreground">{item.label}</dt>
                    <dd className="mt-1 text-xl font-semibold">
                        <FinancialAmount amount={item.amount} />
                    </dd>
                    {item.note && (
                        <dd className="mt-1 text-xs text-muted-foreground">{item.note}</dd>
                    )}
                </div>
            ))}
        </dl>
    );
}

export function AgingBreakdown({
    aging,
    compact = false,
}: {
    aging: ReceivableAging;
    compact?: boolean;
}) {
    return (
        <dl
            className={
                compact ? 'mt-2 grid gap-1' : 'grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5'
            }
        >
            {Object.values(agingBuckets).map(({ field, label }) => (
                <div key={field} className="min-w-0 rounded-xl border bg-background px-3 py-2">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="text-sm font-medium">
                        <FinancialAmount amount={aging[field]} />
                    </dd>
                </div>
            ))}
        </dl>
    );
}

export function FinancialTable({
    caption,
    headers,
    rows,
    empty,
}: {
    caption: string;
    headers: string[];
    rows: { id: string; cells: Record<string, ReactNode> }[];
    empty: string;
}) {
    if (!rows.length) return <p className="rounded-xl bg-muted p-4 text-sm">{empty}</p>;

    return (
        <div className="overflow-x-auto">
            <table className="w-full text-left text-sm" role="table">
                <caption className="sr-only">{caption}</caption>
                <thead role="rowgroup" className="max-lg:sr-only">
                    <tr role="row" className="border-b text-muted-foreground">
                        {headers.map((header) => (
                            <th
                                key={header}
                                role="columnheader"
                                scope="col"
                                className="px-2 py-3 font-medium"
                            >
                                {header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody role="rowgroup" className="max-lg:grid max-lg:gap-3">
                    {rows.map((row) => (
                        <tr
                            key={row.id}
                            role="row"
                            className="lg:border-b lg:last:border-0 max-lg:grid max-lg:gap-2 max-lg:rounded-xl max-lg:border max-lg:p-3"
                        >
                            {headers.map((header) => (
                                <td
                                    key={header}
                                    role="cell"
                                    className="min-w-0 wrap-anywhere align-top lg:px-2 lg:py-3 max-lg:grid max-lg:grid-cols-[minmax(5.5rem,0.65fr)_minmax(0,1fr)] max-lg:gap-2"
                                >
                                    <span
                                        aria-hidden
                                        className="text-xs text-muted-foreground lg:hidden"
                                    >
                                        {header}
                                    </span>
                                    <div className="min-w-0">{row.cells[header]}</div>
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export function FinancialPagination({
    label,
    meta,
    href,
}: {
    label: string;
    meta: { page: number; totalPages: number; totalItems: number };
    href: (page: number) => string;
}) {
    return (
        <nav
            aria-label={label}
            className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm"
        >
            <p>
                {meta.totalItems} {meta.totalItems === 1 ? 'result' : 'results'} / Page {meta.page}{' '}
                of {Math.max(1, meta.totalPages)}
            </p>
            <div className="flex flex-wrap gap-2">
                {meta.page > 1 && (
                    <Link
                        prefetch={false}
                        className={buttonVariants({ variant: 'outline' })}
                        href={href(meta.page - 1)}
                    >
                        Previous
                    </Link>
                )}
                {meta.page < meta.totalPages && (
                    <Link
                        prefetch={false}
                        className={buttonVariants({ variant: 'outline' })}
                        href={href(meta.page + 1)}
                    >
                        Next
                    </Link>
                )}
            </div>
        </nav>
    );
}

export function FinancialNotice({
    title,
    message,
    href,
    linkLabel = 'Try again',
}: {
    title: string;
    message: string;
    href?: string;
    linkLabel?: string;
}) {
    return (
        <section className="space-y-3">
            <h1 className="text-2xl font-semibold">{title}</h1>
            <p role="alert" className="text-sm">
                {message}
            </p>
            {href && (
                <a className="inline-block text-sm underline" href={href}>
                    {linkLabel}
                </a>
            )}
        </section>
    );
}

export function FinancialLoading({ label }: { label: string }) {
    return (
        <section role="status" aria-label={label} className="space-y-5 p-6">
            <p className="text-sm text-muted-foreground">{label}</p>
            <div aria-hidden className="grid gap-3 motion-safe:animate-pulse sm:grid-cols-2">
                <div className="h-24 rounded-2xl bg-muted" />
                <div className="h-24 rounded-2xl bg-muted" />
                <div className="h-48 rounded-2xl bg-muted sm:col-span-2" />
            </div>
        </section>
    );
}
