'use client';

import { useActionState, useId, useState } from 'react';
import type { DeliveryRun } from '@ancastle/types';
import type { ManagementActionState } from '@/lib/management/action-state';
import { Button } from '@/components/ui/button';
import { deriveIdempotencyKey } from '@/lib/management/idempotency-key';
import { recordDeliveryOutcomeAction } from './actions';

type OutcomeLine = {
    orderLineId: string;
    label: string;
    remainingQuantity: string;
    unit: string;
    poultry: boolean;
};

const empty: ManagementActionState = {};
const inputClass = 'h-10 w-full rounded-md border bg-background px-3 text-sm';

export function DeliveryStopOutcome({
    organizationId,
    farmId,
    run,
    stopId,
    lines,
    flocks,
    commandSeed,
    canPartial,
}: {
    organizationId: string;
    farmId: string;
    run: DeliveryRun;
    stopId: string;
    lines: OutcomeLine[];
    flocks: Array<{ id: string; code: string; name: string }>;
    commandSeed: string;
    canPartial: boolean;
}) {
    const [state, formAction, pending] = useActionState(recordDeliveryOutcomeAction, empty);
    const [outcome, setOutcome] = useState<'COMPLETE' | 'PARTIAL' | 'FAIL'>('COMPLETE');
    const [revision, setRevision] = useState(0);
    const [quantities, setQuantities] = useState(() =>
        Object.fromEntries(lines.map((line) => [line.orderLineId, line.remainingQuantity])),
    );
    const formId = useId();
    const key = deriveIdempotencyKey(
        `${commandSeed}:${formId}:${stopId}:${outcome}:${run.version}:${revision}:${state.resourceId ?? ''}`,
    );
    return (
        <form
            action={formAction}
            onChange={() => setRevision((current) => current + 1)}
            className="space-y-3 rounded-lg border border-dashed p-3"
        >
            <input type="hidden" name="organization" value={organizationId} />
            <input type="hidden" name="farm" value={farmId} />
            <input type="hidden" name="runId" value={run.id} />
            <input type="hidden" name="stopId" value={stopId} />
            <input type="hidden" name="expectedVersion" value={run.version} />
            <input type="hidden" name="idempotencyKey" value={key} />
            <h4 className="font-medium">Record customer handover</h4>
            <p className="text-sm text-muted-foreground">
                Confirmed quantities post the M5 fulfilment and inventory movement once.
            </p>
            <label className="block text-sm">
                Outcome
                <select
                    className={`${inputClass} mt-1`}
                    value={outcome}
                    onChange={(event) => setOutcome(event.target.value as typeof outcome)}
                >
                    <option value="COMPLETE">Complete stop</option>
                    {canPartial && <option value="PARTIAL">Partial delivery</option>}
                    <option value="FAIL">Delivery failed</option>
                </select>
            </label>
            {outcome !== 'FAIL' && (
                <div className="space-y-3">
                    {lines.map((line) => (
                        <div key={line.orderLineId} className="grid gap-2 sm:grid-cols-2">
                            <label className="block text-sm">
                                {line.label} · remaining {line.remainingQuantity} {line.unit}
                                <input
                                    className={`${inputClass} mt-1`}
                                    name={`quantity-${line.orderLineId}`}
                                    inputMode="decimal"
                                    value={quantities[line.orderLineId] ?? '0'}
                                    onChange={(event) =>
                                        setQuantities((current) => ({
                                            ...current,
                                            [line.orderLineId]: event.target.value,
                                        }))
                                    }
                                    required
                                />
                            </label>
                            {line.poultry && (
                                <label className="block text-sm">
                                    Source flock
                                    <select
                                        className={`${inputClass} mt-1`}
                                        name={`flock-${line.orderLineId}`}
                                        defaultValue=""
                                        required
                                    >
                                        <option value="" disabled>
                                            Select flock
                                        </option>
                                        {flocks.map((flock) => (
                                            <option key={flock.id} value={flock.id}>
                                                {flock.code} · {flock.name}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            )}
                            <input
                                type="hidden"
                                name={`unit-${line.orderLineId}`}
                                value={line.unit}
                            />
                        </div>
                    ))}
                    <label className="block text-sm">
                        Recipient response
                        <select className={`${inputClass} mt-1`} name="recipientAcknowledgement">
                            <option value="ACKNOWLEDGED">Acknowledged</option>
                            <option value="DECLINED">Declined</option>
                            <option value="UNAVAILABLE">Unavailable</option>
                        </select>
                    </label>
                </div>
            )}
            <label className="block text-sm">
                Reason {outcome !== 'COMPLETE' && '(required)'}
                <textarea
                    className="mt-1 min-h-20 w-full rounded-md border bg-background p-3 text-sm"
                    name="reason"
                    required={outcome !== 'COMPLETE'}
                    maxLength={500}
                />
            </label>
            <input type="hidden" name="action" value={outcome} />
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
            <Button type="submit" size="sm" disabled={pending}>
                {pending ? 'Saving…' : 'Record outcome'}
            </Button>
        </form>
    );
}
