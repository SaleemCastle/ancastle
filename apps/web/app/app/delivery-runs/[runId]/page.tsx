import type { Metadata } from 'next';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { z } from 'zod';
import {
    resourceIdSchema,
    deliveryDriverListResponseSchema,
    deliveryEventListResponseSchema,
    deliveryRunResponseSchema,
    deliveryVehicleListResponseSchema,
    orderDetailResponseSchema,
    deliveryRunExpensesResponseSchema,
} from '@ancastle/validation';
import { ManagementPage } from '@/components/management/page';
import { ManagementApiError, managementApi } from '@/lib/management/api';
import { applicationHref, type ApplicationSearch } from '@/lib/application/selection';
import { subtractDeliveryQuantity } from '@/lib/management/delivery-quantity';
import { DeliveryRunControls } from '../delivery-run-controls';
import { DeliveryStopOutcome } from '../delivery-stop-outcome';
import { linkDeliveryRunExpenseAction } from '../actions';

const flockOptionsSchema = z.object({
    data: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
});

export const metadata: Metadata = { title: 'Delivery run | Ancastle Farms' };

export default async function DeliveryRunDetailPage({
    params,
    searchParams,
}: {
    params: Promise<{ runId: string }>;
    searchParams: Promise<ApplicationSearch>;
}) {
    const runId = resourceIdSchema.safeParse((await params).runId);
    if (!runId.success) throw new ManagementApiError('VALIDATION_ERROR');
    return (
        <ManagementPage
            searchParams={searchParams}
            activePath="/app/delivery-runs"
            title="Delivery run"
            render={async (context) => {
                const current = context.current!;
                const farm = context.farm;
                if (!farm)
                    return (
                        <section className="rounded-xl border bg-card p-5">
                            <h2 className="font-semibold">Choose a farm</h2>
                            <p className="mt-1 text-sm">
                                Select an authorized farm to open this run.
                            </p>
                        </section>
                    );
                if (!current.permissions.includes('delivery-directory:read'))
                    throw new ManagementApiError('FORBIDDEN');
                const base = `organizations/${current.organization.id}/farms/${farm.id}/delivery-runs`;
                const canReadExpenses = current.permissions.includes('expense:read');
                const [runResult, eventResult, drivers, vehicles, expenseResult] =
                    await Promise.all([
                        managementApi(`${base}/${runId.data}`, deliveryRunResponseSchema),
                        managementApi(
                            `${base}/${runId.data}/events?page=1&pageSize=100`,
                            deliveryEventListResponseSchema,
                        ),
                        current.permissions.includes('delivery-directory:manage')
                            ? managementApi(
                                  `organizations/${current.organization.id}/delivery-drivers?page=1&pageSize=100`,
                                  deliveryDriverListResponseSchema,
                              )
                            : Promise.resolve(null),
                        current.permissions.includes('delivery-directory:manage')
                            ? managementApi(
                                  `organizations/${current.organization.id}/delivery-vehicles?page=1&pageSize=100`,
                                  deliveryVehicleListResponseSchema,
                              )
                            : Promise.resolve(null),
                        canReadExpenses
                            ? managementApi(
                                  `${base}/${runId.data}/expenses`,
                                  deliveryRunExpensesResponseSchema,
                              )
                            : Promise.resolve(null),
                    ]);
                const run = runResult.data;
                const orders = current.permissions.includes('order:read')
                    ? await Promise.all(
                          run.stops.map(async (stop) => {
                              try {
                                  return [
                                      stop.orderId,
                                      (
                                          await managementApi(
                                              `organizations/${current.organization.id}/orders/${stop.orderId}`,
                                              orderDetailResponseSchema,
                                          )
                                      ).data,
                                  ] as const;
                              } catch {
                                  return [stop.orderId, null] as const;
                              }
                          }),
                      )
                    : [];
                const orderMap = new Map(orders);
                const hasPoultry = run.stops.some((stop) =>
                    orderMap.get(stop.orderId)?.lines.some((line) => line.kind === 'POULTRY'),
                );
                const flocks =
                    hasPoultry && current.permissions.includes('flock:read')
                        ? await managementApi(
                              `organizations/${current.organization.id}/farms/${farm.id}/flocks?page=1&pageSize=100&isActive=true`,
                              flockOptionsSchema,
                          )
                        : { data: [] };
                const statusLabel = run.status.replaceAll('_', ' ');
                const canManage = current.permissions.includes('delivery-directory:manage');
                const canExecute = current.permissions.includes('delivery:execute');
                const canLinkExpense = canManage && current.permissions.includes('expense:manage');
                return (
                    <div className="space-y-6">
                        <Link
                            href={applicationHref(
                                '/app/delivery-runs',
                                current.organization.id,
                                farm.id,
                            )}
                            className="text-sm underline"
                        >
                            ← All delivery runs
                        </Link>
                        <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border bg-card p-4 sm:p-6">
                            <div>
                                <p className="text-sm text-muted-foreground">
                                    Scheduled date · {run.scheduledDate}
                                </p>
                                <h1 className="mt-1 text-2xl font-semibold">Delivery run</h1>
                                <p className="mt-2 text-sm">
                                    {run.stops.length} {run.stops.length === 1 ? 'stop' : 'stops'} ·
                                    version {run.version}
                                </p>
                            </div>
                            <span className="rounded-full border px-3 py-1.5 text-sm">
                                {statusLabel}
                            </span>
                        </header>
                        <section className="space-y-3">
                            <h2 className="text-lg font-semibold">Stops</h2>
                            {run.stops.map((stop, index) => {
                                const order = orderMap.get(stop.orderId);
                                return (
                                    <article
                                        key={stop.id}
                                        className="space-y-3 rounded-xl border bg-card p-4 sm:p-5"
                                    >
                                        <div className="flex flex-wrap justify-between gap-2">
                                            <h3 className="font-semibold">
                                                Stop {index + 1} ·{' '}
                                                {stop.method === 'PICKUP'
                                                    ? 'Customer pickup'
                                                    : 'Delivery'}
                                            </h3>
                                            <span className="text-sm">
                                                {stop.scheduledTime} ·{' '}
                                                {stop.status.replaceAll('_', ' ')}
                                            </span>
                                        </div>
                                        {order ? (
                                            <p className="text-sm">
                                                <Link
                                                    className="underline"
                                                    href={applicationHref(
                                                        `/app/orders/${order.id}`,
                                                        current.organization.id,
                                                    )}
                                                >
                                                    {order.code}
                                                </Link>{' '}
                                                · {order.customer.name}
                                            </p>
                                        ) : (
                                            <p className="break-all text-xs text-muted-foreground">
                                                Order reference: {stop.orderId}
                                            </p>
                                        )}
                                        {stop.method === 'DELIVERY' && (
                                            <p className="text-sm">{stop.deliveryAddress}</p>
                                        )}
                                        {stop.deliveryInstructions && (
                                            <p className="text-sm text-muted-foreground">
                                                {stop.deliveryInstructions}
                                            </p>
                                        )}
                                        <div className="overflow-x-auto">
                                            <table className="w-full min-w-[28rem] text-left text-sm">
                                                <thead>
                                                    <tr className="border-b text-muted-foreground">
                                                        <th className="py-2 pr-3 font-medium">
                                                            Order line
                                                        </th>
                                                        <th className="py-2 pr-3 font-medium">
                                                            Scheduled
                                                        </th>
                                                        <th className="py-2 pr-3 font-medium">
                                                            Delivered
                                                        </th>
                                                        <th className="py-2 font-medium">Unit</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {stop.lines.map((line) => {
                                                        const orderLine = order?.lines.find(
                                                            (entry) =>
                                                                entry.id === line.orderLineId,
                                                        );
                                                        return (
                                                            <tr
                                                                key={line.orderLineId}
                                                                className="border-b last:border-0"
                                                            >
                                                                <td className="py-2 pr-3">
                                                                    {orderLine?.productName ??
                                                                        line.orderLineId}
                                                                </td>
                                                                <td className="py-2 pr-3">
                                                                    {line.plannedQuantity}
                                                                </td>
                                                                <td className="py-2 pr-3">
                                                                    {line.deliveredQuantity}
                                                                </td>
                                                                <td className="py-2">
                                                                    {line.unit}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                        {canExecute &&
                                            (stop.status === 'READY' ||
                                                stop.status === 'IN_TRANSIT') && (
                                                <DeliveryStopOutcome
                                                    organizationId={current.organization.id}
                                                    farmId={farm.id}
                                                    run={run}
                                                    stopId={stop.id}
                                                    commandSeed={randomUUID()}
                                                    flocks={flocks.data}
                                                    canPartial={stop.status === 'IN_TRANSIT'}
                                                    lines={stop.lines
                                                        .map((line) => {
                                                            const orderLine = order?.lines.find(
                                                                (entry) =>
                                                                    entry.id === line.orderLineId,
                                                            );
                                                            return {
                                                                orderLineId: line.orderLineId,
                                                                label:
                                                                    orderLine?.productName ??
                                                                    `Order line ${line.orderLineId}`,
                                                                remainingQuantity:
                                                                    subtractDeliveryQuantity(
                                                                        line.plannedQuantity,
                                                                        line.deliveredQuantity,
                                                                    ),
                                                                unit: line.unit,
                                                                poultry:
                                                                    orderLine?.kind === 'POULTRY',
                                                            };
                                                        })
                                                        .filter(
                                                            (line) =>
                                                                line.remainingQuantity !== '0',
                                                        )}
                                                />
                                            )}
                                    </article>
                                );
                            })}
                        </section>
                        {canReadExpenses && (
                            <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
                                <div>
                                    <h2 className="font-semibold">Attributed delivery expenses</h2>
                                    <p className="mt-1 text-sm text-muted-foreground">
                                        Existing posted farm expenses only. Shared unallocated
                                        expenses stay unallocated; linking does not create a second
                                        expense or change customer fees.
                                    </p>
                                </div>
                                <p className="text-sm">
                                    Run cost · JMD {expenseResult?.data.total ?? '0.00'}
                                </p>
                                {expenseResult?.data.expenses.length ? (
                                    <ul className="space-y-2 text-sm">
                                        {expenseResult.data.expenses.map((expense) => (
                                            <li
                                                key={expense.expenseId}
                                                className="flex flex-wrap justify-between gap-2 border-t pt-2"
                                            >
                                                <span>
                                                    {expense.occurredOn} · {expense.categoryName} ·{' '}
                                                    {expense.description}
                                                </span>
                                                <span>JMD {expense.amount}</span>
                                            </li>
                                        ))}
                                    </ul>
                                ) : (
                                    <p className="text-sm text-muted-foreground">
                                        No posted expenses are attributed to this run.
                                    </p>
                                )}
                                {canLinkExpense && (
                                    <form
                                        action={linkDeliveryRunExpenseAction}
                                        className="flex flex-wrap items-end gap-3 border-t pt-3"
                                    >
                                        <input
                                            type="hidden"
                                            name="organization"
                                            value={current.organization.id}
                                        />
                                        <input type="hidden" name="farm" value={farm.id} />
                                        <input type="hidden" name="runId" value={run.id} />
                                        <label className="min-w-64 flex-1 space-y-1 text-sm">
                                            Posted farm expense ID
                                            <input
                                                className="block h-10 w-full rounded-md border bg-background px-3"
                                                name="expenseId"
                                                required
                                                pattern="[0-9a-fA-F-]{36}"
                                            />
                                        </label>
                                        <button
                                            className="h-10 rounded-md bg-primary px-4 text-sm text-primary-foreground"
                                            type="submit"
                                        >
                                            Attribute expense
                                        </button>
                                    </form>
                                )}
                            </section>
                        )}
                        {(canManage || canExecute) && (
                            <DeliveryRunControls
                                organizationId={current.organization.id}
                                farmId={farm.id}
                                run={run}
                                commandSeed={randomUUID()}
                                drivers={drivers?.data ?? []}
                                vehicles={vehicles?.data ?? []}
                                canManage={canManage}
                                canExecute={canExecute}
                            />
                        )}
                        <section className="rounded-xl border bg-card p-4 sm:p-5">
                            <h2 className="font-semibold">Run history</h2>
                            <ol className="mt-3 space-y-3">
                                {eventResult.data.map((event) => (
                                    <li key={event.id} className="border-l-2 pl-3 text-sm">
                                        <p className="font-medium">
                                            {event.action.replaceAll('_', ' ')} ·{' '}
                                            {event.toStatus.replaceAll('_', ' ')}
                                        </p>
                                        <p className="text-muted-foreground">
                                            {new Date(event.createdAt).toLocaleString('en-JM')}
                                        </p>
                                        {event.reason && <p className="mt-1">{event.reason}</p>}
                                        {event.recipientAcknowledgement && (
                                            <p className="mt-1">
                                                Recipient response:{' '}
                                                {event.recipientAcknowledgement
                                                    .replaceAll('_', ' ')
                                                    .toLowerCase()}
                                                {event.recipientAcknowledgedAt &&
                                                    ` · ${new Date(event.recipientAcknowledgedAt).toLocaleString('en-JM')}`}
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ol>
                        </section>
                    </div>
                );
            }}
        />
    );
}
