import type { Metadata } from 'next';
import Link from 'next/link';
import {
    deliveryRunExpensesResponseSchema,
    deliveryRunListResponseSchema,
    deliveryRunQuerySchema,
} from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { Button } from '@/components/ui/button';
import {
    formatJmdCents,
    jmdAmountCents,
    summarizeDeliveryRuns,
} from '@/lib/management/delivery-summary';

export const metadata: Metadata = { title: 'Delivery summary | Ancastle Farms' };

function jamaicaToday() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Jamaica',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(new Date());
    const part = (type: Intl.DateTimeFormatPartTypes) =>
        parts.find((value) => value.type === type)?.value ?? '';
    return `${part('year')}-${part('month')}-${part('day')}`;
}

function thirtyDaysBefore(date: string) {
    const value = new Date(`${date}T00:00:00.000Z`);
    value.setUTCDate(value.getUTCDate() - 29);
    return value.toISOString().slice(0, 10);
}

export default function DeliverySummaryPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/delivery-runs"
            title="Delivery summary"
            render={async (context, search) => {
                const current = context.current!;
                if (!current.permissions.includes('delivery-directory:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const farm = context.farm;
                if (!farm)
                    return (
                        <section className="rounded-xl border bg-card p-5">
                            <h2 className="font-semibold">Choose a farm</h2>
                            <p className="mt-1 text-sm text-muted-foreground">
                                Delivery summaries are scoped to an authorized farm.
                            </p>
                            {current.farms.length > 0 && (
                                <form
                                    action="/app/delivery-runs/summary"
                                    className="mt-4 flex gap-2"
                                >
                                    <input
                                        type="hidden"
                                        name="organization"
                                        value={current.organization.id}
                                    />
                                    <select
                                        className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3"
                                        name="farm"
                                        aria-label="Farm"
                                        defaultValue=""
                                        required
                                    >
                                        <option value="" disabled>
                                            Select farm
                                        </option>
                                        {current.farms.map((option) => (
                                            <option key={option.id} value={option.id}>
                                                {option.name} ({option.code})
                                            </option>
                                        ))}
                                    </select>
                                    <Button>Use farm</Button>
                                </form>
                            )}
                        </section>
                    );

                const today = jamaicaToday();
                const from = search.scheduledDateFrom
                    ? String(search.scheduledDateFrom)
                    : thirtyDaysBefore(today);
                const to = search.scheduledDateTo ? String(search.scheduledDateTo) : today;
                const filters = deliveryRunQuerySchema.safeParse({
                    page: 1,
                    pageSize: 100,
                    scheduledDateFrom: from,
                    scheduledDateTo: to,
                });
                if (!filters.success) throw new ManagementApiError('VALIDATION_ERROR');
                const base = `organizations/${current.organization.id}/farms/${farm.id}/delivery-runs`;
                const loadPage = (page: number) => {
                    const query = new URLSearchParams({
                        page: String(page),
                        pageSize: String(filters.data.pageSize),
                        scheduledDateFrom: filters.data.scheduledDateFrom!,
                        scheduledDateTo: filters.data.scheduledDateTo!,
                    });
                    return managementApi(`${base}?${query}`, deliveryRunListResponseSchema);
                };
                const firstPage = await loadPage(1);
                const laterPages = [];
                for (let first = 2; first <= firstPage.meta.totalPages; first += 10) {
                    const pages = await Promise.all(
                        Array.from(
                            { length: Math.min(10, firstPage.meta.totalPages - first + 1) },
                            (_, index) => loadPage(first + index),
                        ),
                    );
                    laterPages.push(...pages);
                }
                const runs = [...firstPage.data, ...laterPages.flatMap((page) => page.data)];
                const summary = summarizeDeliveryRuns(runs);
                const canReadExpenses = current.permissions.includes('expense:read');
                const runCosts = new Map<string, string>();
                if (canReadExpenses) {
                    for (let first = 0; first < runs.length; first += 10) {
                        const batch = await Promise.all(
                            runs.slice(first, first + 10).map(async (run) => {
                                const response = await managementApi(
                                    `${base}/${run.id}/expenses`,
                                    deliveryRunExpensesResponseSchema,
                                );
                                return [run.id, response.data.total] as const;
                            }),
                        );
                        for (const [runId, amount] of batch) runCosts.set(runId, amount);
                    }
                }
                const centsByDate = new Map<string, bigint>();
                let totalCents = BigInt(0);
                for (const run of runs) {
                    const amount = runCosts.get(run.id) ?? '0.00';
                    const cents = jmdAmountCents(amount);
                    totalCents += cents;
                    centsByDate.set(
                        run.scheduledDate,
                        (centsByDate.get(run.scheduledDate) ?? BigInt(0)) + cents,
                    );
                }
                const farmName =
                    current.farms.find((entry) => entry.id === farm.id)?.name ?? 'Selected farm';
                return (
                    <div className="space-y-6">
                        <header className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                                <p className="text-sm text-muted-foreground">Farm · {farmName}</p>
                                <h1 className="mt-1 text-2xl font-semibold">Delivery summary</h1>
                            </div>
                            <Link
                                className="inline-flex min-h-10 items-center rounded-md border px-3 text-sm underline"
                                href={applicationHref(
                                    '/app/delivery-runs',
                                    current.organization.id,
                                    farm.id,
                                )}
                            >
                                View delivery runs
                            </Link>
                        </header>

                        <form
                            action="/app/delivery-runs/summary"
                            className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 sm:p-5"
                        >
                            <input
                                type="hidden"
                                name="organization"
                                value={current.organization.id}
                            />
                            <input type="hidden" name="farm" value={farm.id} />
                            <label className="space-y-1 text-sm">
                                Scheduled from
                                <input
                                    className="block h-10 w-full rounded-md border bg-background px-3"
                                    type="date"
                                    name="scheduledDateFrom"
                                    defaultValue={from}
                                    required
                                />
                            </label>
                            <label className="space-y-1 text-sm">
                                Scheduled to
                                <input
                                    className="block h-10 w-full rounded-md border bg-background px-3"
                                    type="date"
                                    name="scheduledDateTo"
                                    defaultValue={to}
                                    required
                                />
                            </label>
                            <div className="sm:col-span-2">
                                <Button variant="outline">Apply dates</Button>
                            </div>
                        </form>

                        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                            {[
                                ['Scheduled', summary.counts.scheduled],
                                ['In transit', summary.counts.inTransit],
                                ['Completed', summary.counts.completed],
                                ['Partially completed', summary.counts.partial],
                                ['Failed', summary.counts.failed],
                            ].map(([label, value]) => (
                                <article key={label} className="rounded-xl border bg-card p-4">
                                    <p className="text-sm text-muted-foreground">{label}</p>
                                    <p className="mt-1 text-2xl font-semibold">{value}</p>
                                </article>
                            ))}
                        </section>

                        {canReadExpenses && (
                            <section className="rounded-xl border bg-card p-4">
                                <p className="text-sm text-muted-foreground">
                                    Attributed posted farm expenses for this farm and date range
                                </p>
                                <p className="mt-1 text-2xl font-semibold">
                                    JMD {formatJmdCents(totalCents)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                    Shared-unallocated expenses remain outside run totals. Customer
                                    delivery fees are separate.
                                </p>
                            </section>
                        )}

                        <section className="overflow-hidden rounded-xl border bg-card">
                            <div className="border-b p-4 sm:p-5">
                                <h2 className="font-semibold">Delivery outcomes by date</h2>
                            </div>
                            {summary.byDate.length === 0 ? (
                                <p className="p-5 text-sm">No delivery runs in this date range.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[40rem] text-left text-sm">
                                        <thead>
                                            <tr className="border-b text-muted-foreground">
                                                <th className="p-3 font-medium">Scheduled date</th>
                                                <th className="p-3 font-medium">Scheduled</th>
                                                <th className="p-3 font-medium">In transit</th>
                                                <th className="p-3 font-medium">Completed</th>
                                                <th className="p-3 font-medium">Partial</th>
                                                <th className="p-3 font-medium">Failed</th>
                                                {canReadExpenses && (
                                                    <th className="p-3 font-medium">
                                                        Run costs (JMD)
                                                    </th>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {summary.byDate.map(([date, value]) => (
                                                <tr key={date} className="border-b last:border-0">
                                                    <td className="p-3">{date}</td>
                                                    <td className="p-3">{value.scheduled}</td>
                                                    <td className="p-3">{value.inTransit}</td>
                                                    <td className="p-3">{value.completed}</td>
                                                    <td className="p-3">{value.partial}</td>
                                                    <td className="p-3">{value.failed}</td>
                                                    {canReadExpenses && (
                                                        <td className="p-3">
                                                            {formatJmdCents(
                                                                centsByDate.get(date) ?? BigInt(0),
                                                            )}
                                                        </td>
                                                    )}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>

                        <section className="overflow-hidden rounded-xl border bg-card">
                            <div className="border-b p-4 sm:p-5">
                                <h2 className="font-semibold">Runs by scheduled date</h2>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    {runs.length} runs · {from} through {to}
                                </p>
                            </div>
                            {runs.length === 0 ? (
                                <p className="p-5 text-sm">No delivery runs match these dates.</p>
                            ) : (
                                <div className="overflow-x-auto">
                                    <table className="w-full min-w-[36rem] text-left text-sm">
                                        <thead>
                                            <tr className="border-b text-muted-foreground">
                                                <th className="p-3 font-medium">Scheduled date</th>
                                                <th className="p-3 font-medium">Run</th>
                                                <th className="p-3 font-medium">Stops</th>
                                                <th className="p-3 font-medium">Status</th>
                                                {canReadExpenses && (
                                                    <th className="p-3 font-medium">
                                                        Attributed cost (JMD)
                                                    </th>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {[...runs]
                                                .sort((left, right) =>
                                                    right.scheduledDate.localeCompare(
                                                        left.scheduledDate,
                                                    ),
                                                )
                                                .map((run) => (
                                                    <tr
                                                        key={run.id}
                                                        className="border-b last:border-0"
                                                    >
                                                        <td className="p-3">{run.scheduledDate}</td>
                                                        <td className="p-3">
                                                            <Link
                                                                className="underline"
                                                                href={applicationHref(
                                                                    `/app/delivery-runs/${run.id}`,
                                                                    current.organization.id,
                                                                    farm.id,
                                                                )}
                                                            >
                                                                {run.id}
                                                            </Link>
                                                        </td>
                                                        <td className="p-3">{run.stops.length}</td>
                                                        <td className="p-3">
                                                            {run.status.replaceAll('_', ' ')}
                                                        </td>
                                                        {canReadExpenses && (
                                                            <td className="p-3">
                                                                {runCosts.get(run.id) ?? '0.00'}
                                                            </td>
                                                        )}
                                                    </tr>
                                                ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </section>
                    </div>
                );
            }}
        />
    );
}
