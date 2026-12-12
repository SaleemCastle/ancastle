'use client';

import { useActionState, useId, type ReactNode } from 'react';
import type { DeliveryDriver, DeliveryRun, DeliveryVehicle } from '@ancastle/types';
import type { ManagementActionState } from '@/lib/management/action-state';
import { Button } from '@/components/ui/button';
import { deriveIdempotencyKey } from '@/lib/management/idempotency-key';
import {
    assignDeliveryRunAction,
    cancelDeliveryRunAction,
    dispatchDeliveryRunAction,
    readyDeliveryRunAction,
    rescheduleDeliveryRunAction,
    unassignDeliveryRunAction,
} from './actions';

const empty: ManagementActionState = {};
const inputClass = 'h-10 rounded-md border bg-background px-3 text-sm';
type Action = (state: ManagementActionState, form: FormData) => Promise<ManagementActionState>;

function CommandForm({
    action,
    organizationId,
    farmId,
    run,
    commandSeed,
    button,
    children,
    variant = 'outline',
}: {
    action: Action;
    organizationId: string;
    farmId: string;
    run: DeliveryRun;
    commandSeed: string;
    button: string;
    children?: ReactNode;
    variant?: 'default' | 'outline' | 'destructive' | 'ghost';
}) {
    const [state, formAction, pending] = useActionState(action, empty);
    const formId = useId();
    const key = deriveIdempotencyKey(
        `${commandSeed}:${formId}:${button}:${run.version}:${state.resourceId ?? ''}`,
    );
    return (
        <form action={formAction} className="space-y-2 rounded-lg border p-3">
            <input type="hidden" name="organization" value={organizationId} />
            <input type="hidden" name="farm" value={farmId} />
            <input type="hidden" name="runId" value={run.id} />
            <input type="hidden" name="expectedVersion" value={run.version} />
            <input type="hidden" name="idempotencyKey" value={key} />
            {children}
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
            <Button type="submit" variant={variant} size="sm" disabled={pending}>
                {pending ? 'Saving…' : button}
            </Button>
        </form>
    );
}

export function DeliveryRunControls({
    organizationId,
    farmId,
    run,
    commandSeed,
    drivers,
    vehicles,
    canManage,
    canExecute,
}: {
    organizationId: string;
    farmId: string;
    run: DeliveryRun;
    commandSeed: string;
    drivers: DeliveryDriver[];
    vehicles: DeliveryVehicle[];
    canManage: boolean;
    canExecute: boolean;
}) {
    const editable = run.status === 'PLANNED' || run.status === 'READY';
    const assignedDriver = drivers.find((driver) => driver.userId === run.assignedDriverId);
    const assignedVehicle = vehicles.find((vehicle) => vehicle.id === run.assignedVehicleId);
    return (
        <section className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
            <div>
                <h2 className="font-semibold">Run controls</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                    Every change is versioned and recorded in the delivery history.
                </p>
            </div>
            <p className="text-sm">
                Assigned:{' '}
                {assignedDriver?.displayName ??
                    (run.assignedDriverId ? 'Driver assigned' : 'No driver')}
                {assignedVehicle ? ` · ${assignedVehicle.registrationCode}` : ''}
            </p>
            {canManage && editable && (
                <div className="grid gap-3 lg:grid-cols-2">
                    <CommandForm
                        action={assignDeliveryRunAction}
                        organizationId={organizationId}
                        farmId={farmId}
                        run={run}
                        commandSeed={commandSeed}
                        button="Save assignment"
                    >
                        <label className="block space-y-1 text-sm">
                            Available driver
                            <select
                                className={`${inputClass} w-full`}
                                required
                                name="driverId"
                                defaultValue={run.assignedDriverId ?? ''}
                            >
                                <option value="" disabled>
                                    Select driver
                                </option>
                                {drivers
                                    .filter(
                                        (driver) =>
                                            driver.isActive &&
                                            driver.isAvailable &&
                                            driver.membershipActive,
                                    )
                                    .map((driver) => (
                                        <option key={driver.userId} value={driver.userId}>
                                            {driver.displayName ?? driver.userId}
                                        </option>
                                    ))}
                            </select>
                        </label>
                        <label className="block space-y-1 text-sm">
                            Available vehicle (optional)
                            <select
                                className={`${inputClass} w-full`}
                                name="vehicleId"
                                defaultValue={run.assignedVehicleId ?? ''}
                            >
                                <option value="">No vehicle assigned</option>
                                {vehicles
                                    .filter((vehicle) => vehicle.isActive && vehicle.isAvailable)
                                    .map((vehicle) => (
                                        <option key={vehicle.id} value={vehicle.id}>
                                            {vehicle.registrationCode}
                                            {vehicle.make ? ` · ${vehicle.make}` : ''}
                                            {vehicle.model ? ` ${vehicle.model}` : ''}
                                        </option>
                                    ))}
                            </select>
                        </label>
                    </CommandForm>
                    {run.assignedDriverId && (
                        <CommandForm
                            action={unassignDeliveryRunAction}
                            organizationId={organizationId}
                            farmId={farmId}
                            run={run}
                            commandSeed={commandSeed}
                            button="Remove assignment"
                        />
                    )}
                    <CommandForm
                        action={rescheduleDeliveryRunAction}
                        organizationId={organizationId}
                        farmId={farmId}
                        run={run}
                        commandSeed={commandSeed}
                        button="Reschedule"
                    >
                        <label className="block space-y-1 text-sm">
                            New delivery date
                            <input
                                className={`${inputClass} w-full`}
                                type="date"
                                name="scheduledDate"
                                required
                                defaultValue={run.scheduledDate}
                            />
                        </label>
                    </CommandForm>
                    {run.status === 'PLANNED' && (
                        <CommandForm
                            action={readyDeliveryRunAction}
                            organizationId={organizationId}
                            farmId={farmId}
                            run={run}
                            commandSeed={commandSeed}
                            button="Mark ready"
                        />
                    )}
                    {run.status === 'READY' && canExecute && (
                        <CommandForm
                            action={dispatchDeliveryRunAction}
                            organizationId={organizationId}
                            farmId={farmId}
                            run={run}
                            commandSeed={commandSeed}
                            button="Dispatch run"
                            variant="default"
                        />
                    )}
                    {editable && (
                        <CommandForm
                            action={cancelDeliveryRunAction}
                            organizationId={organizationId}
                            farmId={farmId}
                            run={run}
                            commandSeed={commandSeed}
                            button="Cancel run"
                            variant="destructive"
                        >
                            <label className="block space-y-1 text-sm">
                                Cancellation reason
                                <input
                                    className={`${inputClass} w-full`}
                                    name="reason"
                                    minLength={1}
                                    maxLength={500}
                                    required
                                />
                            </label>
                        </CommandForm>
                    )}
                </div>
            )}
            {!canManage && canExecute && run.status === 'READY' && (
                <CommandForm
                    action={dispatchDeliveryRunAction}
                    organizationId={organizationId}
                    farmId={farmId}
                    run={run}
                    commandSeed={commandSeed}
                    button="Dispatch run"
                    variant="default"
                />
            )}
        </section>
    );
}
