import type { DeliveryRun, DeliveryStatus } from '@ancastle/types';

export interface DeliveryDateSummary {
    scheduled: number;
    inTransit: number;
    completed: number;
    partial: number;
    failed: number;
}

export function jmdAmountCents(amount: string): bigint {
    const [whole, fraction = '00'] = amount.split('.');
    return BigInt(whole!) * BigInt(100) + BigInt(fraction.padEnd(2, '0'));
}

export function formatJmdCents(cents: bigint): string {
    return `${cents / BigInt(100)}.${String(cents % BigInt(100)).padStart(2, '0')}`;
}

export function sumJmdAmounts(amounts: string[]): string {
    return formatJmdCents(
        amounts.reduce((total, amount) => total + jmdAmountCents(amount), BigInt(0)),
    );
}

export function summarizeDeliveryRuns(runs: DeliveryRun[]) {
    const byDate = new Map<string, DeliveryDateSummary>();
    const counts: DeliveryDateSummary = {
        scheduled: 0,
        inTransit: 0,
        completed: 0,
        partial: 0,
        failed: 0,
    };
    const include = (target: DeliveryDateSummary, status: DeliveryStatus) => {
        if (status === 'PLANNED' || status === 'READY') target.scheduled += 1;
        else if (status === 'IN_TRANSIT') target.inTransit += 1;
        else if (status === 'COMPLETED') target.completed += 1;
        else if (status === 'PARTIALLY_COMPLETED') target.partial += 1;
        else if (status === 'FAILED') target.failed += 1;
    };
    for (const run of runs) {
        let date = byDate.get(run.scheduledDate);
        if (!date) {
            date = { scheduled: 0, inTransit: 0, completed: 0, partial: 0, failed: 0 };
            byDate.set(run.scheduledDate, date);
        }
        include(counts, run.status);
        include(date, run.status);
    }
    return { counts, byDate: [...byDate].sort(([left], [right]) => right.localeCompare(left)) };
}
