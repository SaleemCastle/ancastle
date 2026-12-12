'use client';

import { useActionState, useState } from 'react';
import type { Order } from '@ancastle/types';
import type { ManagementActionState } from '@/lib/management/action-state';
import { Button } from '@/components/ui/button';
import { deriveIdempotencyKey } from '@/lib/management/idempotency-key';
import {
    createDeliveryRunAction,
    getDeliveryOrderAction,
    searchDeliveryOrdersAction,
} from './actions';

type SearchOrder = {
    id: string;
    code: string;
    customer: { name: string };
    fulfilmentProgress: string | null;
};
type StopDraft = {
    order: Order;
    method: 'DELIVERY' | 'PICKUP';
    scheduledTime: string;
    deliveryAddress: string;
    quantities: Record<string, string>;
};
const initial: ManagementActionState = {};
const inputClass = 'h-10 rounded-md border bg-background px-3 text-sm';

export function DeliveryRunComposer({
    organizationId,
    farmId,
    initialDate,
    commandSeed,
}: {
    organizationId: string;
    farmId: string;
    initialDate: string;
    commandSeed: string;
}) {
    const [state, action, pending] = useActionState(createDeliveryRunAction, initial);
    const [search, setSearch] = useState('');
    const [results, setResults] = useState<SearchOrder[]>([]);
    const [searchError, setSearchError] = useState('');
    const [searching, setSearching] = useState(false);
    const [stops, setStops] = useState<StopDraft[]>([]);
    const [scheduledDate, setScheduledDate] = useState(initialDate);
    const commandKey = state.resourceId
        ? deriveIdempotencyKey(`${commandSeed}:${state.resourceId}`)
        : commandSeed;

    async function findOrders(event: React.FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setSearching(true);
        setSearchError('');
        const result = await searchDeliveryOrdersAction(organizationId, farmId, search);
        setResults(result.data);
        setSearchError(result.error ?? '');
        setSearching(false);
    }

    async function addOrder(orderId: string) {
        if (stops.some((stop) => stop.order.id === orderId)) return;
        const result = await getDeliveryOrderAction(organizationId, farmId, orderId);
        if (!result.data) {
            setSearchError(result.error ?? 'The order could not be loaded.');
            return;
        }
        const order = result.data;
        const lines = order.lines.filter(
            (line) => !line.isRemoved && line.remainingQuantity !== '0',
        );
        if (!lines.length) {
            setSearchError('This order has no eligible remaining quantities.');
            return;
        }
        setStops((current) => [
            ...current,
            {
                order,
                method: order.customer.address ? 'DELIVERY' : 'PICKUP',
                scheduledTime: '09:00',
                deliveryAddress: order.customer.address ?? '',
                quantities: Object.fromEntries(
                    lines.map((line) => [line.id, line.remainingQuantity]),
                ),
            },
        ]);
    }

    function updateStop(index: number, patch: Partial<Omit<StopDraft, 'order' | 'quantities'>>) {
        setStops((current) =>
            current.map((stop, i) => (i === index ? { ...stop, ...patch } : stop)),
        );
    }

    function updateQuantity(index: number, lineId: string, value: string) {
        setStops((current) =>
            current.map((stop, i) =>
                i === index
                    ? { ...stop, quantities: { ...stop.quantities, [lineId]: value } }
                    : stop,
            ),
        );
    }

    const payload = JSON.stringify({
        scheduledDate,
        stops: stops.map((stop) => ({
            orderId: stop.order.id,
            method: stop.method,
            scheduledTime: stop.scheduledTime,
            deliveryAddress: stop.method === 'DELIVERY' ? stop.deliveryAddress : null,
            deliveryInstructions: null,
            lines: stop.order.lines
                .filter(
                    (line) =>
                        !line.isRemoved &&
                        line.remainingQuantity !== '0' &&
                        stop.quantities[line.id]?.trim(),
                )
                .map((line) => ({
                    orderLineId: line.id,
                    quantity: stop.quantities[line.id],
                    unit: line.unit,
                })),
        })),
    });

    return (
        <section
            className="space-y-5 rounded-xl border bg-card p-4 sm:p-6"
            aria-labelledby="create-run-heading"
        >
            <div>
                <h2 id="create-run-heading" className="text-lg font-semibold">
                    Create delivery run
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    Group confirmed order stops for this farm. Schedules reserve eligible
                    quantities; fulfilment occurs at customer handover.
                </p>
            </div>
            <form onSubmit={findOrders} className="flex flex-col gap-2 sm:flex-row">
                <label className="sr-only" htmlFor="delivery-order-search">
                    Search confirmed orders
                </label>
                <input
                    id="delivery-order-search"
                    className={`${inputClass} min-w-0 flex-1`}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search confirmed order or customer"
                />
                <Button type="submit" variant="outline" disabled={searching}>
                    {searching ? 'Searching…' : 'Find orders'}
                </Button>
            </form>
            {searchError && (
                <p role="alert" className="text-sm text-destructive">
                    {searchError}
                </p>
            )}
            {results.length > 0 && (
                <div className="max-h-52 space-y-2 overflow-auto rounded-lg border p-3">
                    {results.map((order) => (
                        <div
                            key={order.id}
                            className="flex flex-wrap items-center justify-between gap-3 text-sm"
                        >
                            <span>
                                <strong>{order.code}</strong> · {order.customer.name} ·{' '}
                                {order.fulfilmentProgress?.replaceAll('_', ' ') ?? 'Confirmed'}
                            </span>
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void addOrder(order.id)}
                                disabled={stops.some((stop) => stop.order.id === order.id)}
                            >
                                Add stop
                            </Button>
                        </div>
                    ))}
                </div>
            )}
            {stops.map((stop, index) => (
                <fieldset key={stop.order.id} className="space-y-3 rounded-lg border p-3 sm:p-4">
                    <legend className="px-1 font-medium">
                        Stop {index + 1}: {stop.order.code} · {stop.order.customer.name}
                    </legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-sm">
                            Method
                            <select
                                className={`${inputClass} block w-full`}
                                value={stop.method}
                                onChange={(event) =>
                                    updateStop(index, {
                                        method: event.target.value as StopDraft['method'],
                                    })
                                }
                            >
                                <option value="DELIVERY">Delivery</option>
                                <option value="PICKUP">Customer pickup</option>
                            </select>
                        </label>
                        <label className="space-y-1 text-sm">
                            Local time (Jamaica)
                            <input
                                className={`${inputClass} block w-full`}
                                type="time"
                                required
                                value={stop.scheduledTime}
                                onChange={(event) =>
                                    updateStop(index, { scheduledTime: event.target.value })
                                }
                            />
                        </label>
                    </div>
                    {stop.method === 'DELIVERY' && (
                        <label className="block space-y-1 text-sm">
                            Delivery address
                            <input
                                className={`${inputClass} w-full`}
                                required
                                maxLength={500}
                                value={stop.deliveryAddress}
                                onChange={(event) =>
                                    updateStop(index, { deliveryAddress: event.target.value })
                                }
                            />
                        </label>
                    )}
                    <div className="space-y-2">
                        <p className="text-sm font-medium">Eligible order quantities</p>
                        {stop.order.lines
                            .filter((line) => !line.isRemoved && line.remainingQuantity !== '0')
                            .map((line) => (
                                <label
                                    key={line.id}
                                    className="grid grid-cols-[minmax(0,1fr)_8rem] items-center gap-2 text-sm"
                                >
                                    <span>
                                        {line.productName} · remaining {line.remainingQuantity}{' '}
                                        {line.unit}
                                    </span>
                                    <input
                                        className={`${inputClass} w-full`}
                                        aria-label={`${line.productName} scheduled quantity`}
                                        inputMode="decimal"
                                        type="number"
                                        min="0"
                                        max={line.remainingQuantity}
                                        step={line.unit === 'EACH' ? '1' : '0.001'}
                                        value={stop.quantities[line.id] ?? ''}
                                        onChange={(event) =>
                                            updateQuantity(index, line.id, event.target.value)
                                        }
                                    />
                                </label>
                            ))}
                    </div>
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setStops((current) => current.filter((_, i) => i !== index))}
                    >
                        Remove stop
                    </Button>
                </fieldset>
            ))}
            <form action={action} className="space-y-3 border-t pt-4">
                <input type="hidden" name="organization" value={organizationId} />
                <input type="hidden" name="farm" value={farmId} />
                <input type="hidden" name="idempotencyKey" value={commandKey} />
                <input type="hidden" name="payload" value={payload} />
                <label className="block max-w-xs space-y-1 text-sm">
                    Scheduled date
                    <input
                        className={`${inputClass} block w-full`}
                        type="date"
                        required
                        value={scheduledDate}
                        onChange={(event) => setScheduledDate(event.target.value)}
                    />
                </label>
                {state.error && (
                    <p role="alert" className="text-sm text-destructive">
                        {state.error}
                    </p>
                )}
                {state.success && (
                    <p role="status" className="text-sm text-emerald-700">
                        {state.success}
                    </p>
                )}
                <Button type="submit" disabled={pending || stops.length === 0}>
                    {pending ? 'Creating…' : 'Create run'}
                </Button>
            </form>
        </section>
    );
}
