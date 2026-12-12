import type { Metadata } from 'next';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import type { DeliveryDriver, DeliveryRun } from '@ancastle/types';
import {
    deliveryRunListResponseSchema,
    deliveryRunQuerySchema,
    deliveryDriverListResponseSchema,
} from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { Button } from '@/components/ui/button';
import { DeliveryRunComposer } from './delivery-run-composer';

export const metadata: Metadata = { title: 'Deliveries | Ancastle Farms' };
type PageResult<T> = {
    data: T[];
    meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
};

export default function DeliveryRunsPage({
    searchParams,
}: {
    searchParams: Promise<ApplicationSearch>;
}) {
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/delivery-runs"
            title="Deliveries"
            render={async (context, search) => {
                const current = context.current!;
                if (!current.permissions.includes('delivery-directory:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const selectedFarm = context.farm;
                const filters = deliveryRunQuerySchema.safeParse({
                    page: search.page,
                    pageSize: search.pageSize,
                    status: search.status,
                    method: search.method,
                    scheduledDateFrom: search.scheduledDateFrom,
                    scheduledDateTo: search.scheduledDateTo,
                    driverId: search.driverId,
                });
                if (!filters.success) throw new ManagementApiError('VALIDATION_ERROR');
                let runs: PageResult<DeliveryRun> | null = null;
                let drivers: PageResult<DeliveryDriver> | null = null;
                if (selectedFarm) {
                    const query = new URLSearchParams({
                        page: String(filters.data.page),
                        pageSize: String(filters.data.pageSize),
                    });
                    for (const key of [
                        'status',
                        'method',
                        'scheduledDateFrom',
                        'scheduledDateTo',
                        'driverId',
                    ] as const) {
                        const value = filters.data[key];
                        if (value) query.set(key, value);
                    }
                    [runs, drivers] = await Promise.all([
                        managementApi(
                            `organizations/${current.organization.id}/farms/${selectedFarm.id}/delivery-runs?${query}`,
                            deliveryRunListResponseSchema,
                        ),
                        managementApi(
                            `organizations/${current.organization.id}/delivery-drivers?page=1&pageSize=100&isActive=true`,
                            deliveryDriverListResponseSchema,
                        ),
                    ]);
                }
                const farmNames = new Map(current.farms.map((farm) => [farm.id, farm.name]));
                const queryValues = new URLSearchParams();
                if (search.status) queryValues.set('status', String(search.status));
                if (search.method) queryValues.set('method', String(search.method));
                if (search.scheduledDateFrom)
                    queryValues.set('scheduledDateFrom', String(search.scheduledDateFrom));
                if (search.scheduledDateTo)
                    queryValues.set('scheduledDateTo', String(search.scheduledDateTo));
                if (search.driverId) queryValues.set('driverId', String(search.driverId));
                const listHref = (page: number) => {
                    const query = new URLSearchParams(queryValues);
                    query.set('page', String(page));
                    const base = applicationHref(
                        '/app/delivery-runs',
                        current.organization.id,
                        selectedFarm?.id,
                    );
                    return `${base}&${query}`;
                };
                const canManage = current.permissions.includes('delivery-directory:manage');
                return (
                    <div className="space-y-6">
                        {!selectedFarm ? (
                            <section className="rounded-xl border bg-card p-5">
                                <h2 className="font-semibold">Choose a farm</h2>
                                <p className="mt-1 text-sm text-muted-foreground">
                                    Delivery runs and order quantities are scoped to one authorized
                                    farm.
                                </p>
                                {current.farms.length ? (
                                    <form
                                        action="/app/delivery-runs"
                                        className="mt-4 flex max-w-lg gap-2"
                                    >
                                        <input
                                            type="hidden"
                                            name="organization"
                                            value={current.organization.id}
                                        />
                                        <label className="sr-only" htmlFor="delivery-farm">
                                            Farm
                                        </label>
                                        <select
                                            className="h-10 min-w-0 flex-1 rounded-md border bg-background px-3"
                                            id="delivery-farm"
                                            name="farm"
                                            required
                                            defaultValue=""
                                        >
                                            <option value="" disabled>
                                                Select farm
                                            </option>
                                            {current.farms.map((farm) => (
                                                <option key={farm.id} value={farm.id}>
                                                    {farm.name} ({farm.code})
                                                </option>
                                            ))}
                                        </select>
                                        <Button>Use farm</Button>
                                    </form>
                                ) : (
                                    <p className="mt-3 text-sm">
                                        No active farms are available to this membership.
                                    </p>
                                )}
                            </section>
                        ) : (
                            <>
                                <section className="rounded-xl border bg-card p-4 sm:p-5">
                                    <p className="mb-3 text-sm text-muted-foreground">
                                        Farm:{' '}
                                        <strong className="text-foreground">
                                            {farmNames.get(selectedFarm.id) ?? 'Selected farm'}
                                        </strong>
                                    </p>
                                    <Link
                                        className="mb-4 mr-2 inline-flex min-h-10 items-center rounded-md border px-3 text-sm underline"
                                        href={applicationHref(
                                            '/app/delivery-runs/summary',
                                            current.organization.id,
                                            selectedFarm.id,
                                        )}
                                    >
                                        Operational summary
                                    </Link>
                                    {current.permissions.includes('delivery:execute') && (
                                        <Link
                                            className="mb-4 inline-flex min-h-10 items-center rounded-md border px-3 text-sm font-medium underline"
                                            href={`${applicationHref('/app/delivery-runs', current.organization.id, selectedFarm.id)}&driverId=${encodeURIComponent(context.user.id)}`}
                                        >
                                            My assigned deliveries
                                        </Link>
                                    )}
                                    <form
                                        action="/app/delivery-runs"
                                        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                                    >
                                        <input
                                            type="hidden"
                                            name="organization"
                                            value={current.organization.id}
                                        />
                                        <input type="hidden" name="farm" value={selectedFarm.id} />
                                        <label className="space-y-1 text-sm">
                                            Status
                                            <select
                                                name="status"
                                                defaultValue={filters.data.status ?? ''}
                                                className="block h-10 w-full rounded-md border bg-background px-3"
                                            >
                                                <option value="">All statuses</option>
                                                {[
                                                    'PLANNED',
                                                    'READY',
                                                    'IN_TRANSIT',
                                                    'COMPLETED',
                                                    'PARTIALLY_COMPLETED',
                                                    'FAILED',
                                                    'CANCELLED',
                                                ].map((value) => (
                                                    <option key={value}>{value}</option>
                                                ))}
                                            </select>
                                        </label>
                                        <label className="space-y-1 text-sm">
                                            Stop method
                                            <select
                                                name="method"
                                                defaultValue={filters.data.method ?? ''}
                                                className="block h-10 w-full rounded-md border bg-background px-3"
                                            >
                                                <option value="">Delivery and pickup</option>
                                                <option value="DELIVERY">Delivery</option>
                                                <option value="PICKUP">Customer pickup</option>
                                            </select>
                                        </label>
                                        <label className="space-y-1 text-sm">
                                            From date
                                            <input
                                                name="scheduledDateFrom"
                                                type="date"
                                                defaultValue={filters.data.scheduledDateFrom ?? ''}
                                                className="block h-10 w-full rounded-md border bg-background px-3"
                                            />
                                        </label>
                                        <label className="space-y-1 text-sm">
                                            To date
                                            <input
                                                name="scheduledDateTo"
                                                type="date"
                                                defaultValue={filters.data.scheduledDateTo ?? ''}
                                                className="block h-10 w-full rounded-md border bg-background px-3"
                                            />
                                        </label>
                                        {drivers?.data.length ? (
                                            <label className="space-y-1 text-sm">
                                                Driver
                                                <select
                                                    name="driverId"
                                                    defaultValue={filters.data.driverId ?? ''}
                                                    className="block h-10 w-full rounded-md border bg-background px-3"
                                                >
                                                    <option value="">All drivers</option>
                                                    {drivers.data.map((driver) => (
                                                        <option
                                                            key={driver.userId}
                                                            value={driver.userId}
                                                        >
                                                            {driver.displayName ?? driver.userId}
                                                        </option>
                                                    ))}
                                                </select>
                                            </label>
                                        ) : null}
                                        <div className="flex items-end gap-2">
                                            <Button type="submit" variant="outline">
                                                Apply filters
                                            </Button>
                                            <Link
                                                className="rounded-md px-3 py-2 text-sm underline"
                                                href={applicationHref(
                                                    '/app/delivery-runs',
                                                    current.organization.id,
                                                    selectedFarm.id,
                                                )}
                                            >
                                                Clear
                                            </Link>
                                        </div>
                                    </form>
                                </section>
                                <section className="overflow-hidden rounded-xl border bg-card">
                                    <div className="border-b p-4 sm:p-5">
                                        <h2 className="font-semibold">Scheduled runs</h2>
                                        <p className="mt-1 text-sm text-muted-foreground">
                                            {runs?.meta.totalItems ?? 0} runs match this farm and
                                            filter.
                                        </p>
                                    </div>
                                    {runs?.data.length ? (
                                        <div className="divide-y">
                                            {runs.data.map((run) => (
                                                <Link
                                                    key={run.id}
                                                    href={applicationHref(
                                                        `/app/delivery-runs/${run.id}`,
                                                        current.organization.id,
                                                        selectedFarm.id,
                                                    )}
                                                    className="block p-4 transition hover:bg-muted/50 sm:p-5"
                                                >
                                                    <div className="flex flex-wrap items-start justify-between gap-3">
                                                        <div>
                                                            <p className="font-medium">
                                                                {new Date(
                                                                    `${run.scheduledDate}T12:00:00-05:00`,
                                                                ).toLocaleDateString('en-JM')}{' '}
                                                                · {run.stops.length}{' '}
                                                                {run.stops.length === 1
                                                                    ? 'stop'
                                                                    : 'stops'}
                                                            </p>
                                                            <p className="mt-1 text-sm text-muted-foreground">
                                                                {run.stops
                                                                    .map(
                                                                        (stop) =>
                                                                            `${stop.method === 'PICKUP' ? 'Pickup' : 'Delivery'} ${stop.scheduledTime}`,
                                                                    )
                                                                    .join(' · ')}
                                                            </p>
                                                        </div>
                                                        <span className="rounded-full border px-2.5 py-1 text-xs">
                                                            {run.status.replaceAll('_', ' ')}
                                                        </span>
                                                    </div>
                                                </Link>
                                            ))}
                                        </div>
                                    ) : (
                                        <p className="p-5 text-sm text-muted-foreground">
                                            No delivery runs match this farm and filter.
                                        </p>
                                    )}
                                    {runs && runs.meta.totalPages > 1 && (
                                        <div className="flex justify-between border-t p-4 text-sm">
                                            <span>
                                                Page {runs.meta.page} of {runs.meta.totalPages}
                                            </span>
                                            <span className="flex gap-4">
                                                {runs.meta.page > 1 && (
                                                    <Link
                                                        className="underline"
                                                        href={listHref(runs.meta.page - 1)}
                                                    >
                                                        Previous
                                                    </Link>
                                                )}
                                                {runs.meta.page < runs.meta.totalPages && (
                                                    <Link
                                                        className="underline"
                                                        href={listHref(runs.meta.page + 1)}
                                                    >
                                                        Next
                                                    </Link>
                                                )}
                                            </span>
                                        </div>
                                    )}
                                </section>
                                {canManage && current.permissions.includes('order:read') && (
                                    <DeliveryRunComposer
                                        organizationId={current.organization.id}
                                        farmId={selectedFarm.id}
                                        initialDate={new Date().toLocaleDateString('en-CA', {
                                            timeZone: 'America/Jamaica',
                                        })}
                                        commandSeed={randomUUID()}
                                    />
                                )}
                            </>
                        )}
                    </div>
                );
            }}
        />
    );
}
