import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { DeliveryRun } from '@ancastle/types';
import { formatJmdCents, summarizeDeliveryRuns, sumJmdAmounts } from './delivery-summary';

function run(status: DeliveryRun['status'], date: string): DeliveryRun {
    return {
        id: randomUUID(),
        farmId: randomUUID(),
        scheduledDate: date,
        status,
        assignedDriverId: null,
        assignedVehicleId: null,
        version: 1,
        stops: [],
        createdAt: `${date}T00:00:00.000Z`,
        updatedAt: `${date}T00:00:00.000Z`,
    };
}

describe('summarizeDeliveryRuns', () => {
    it('groups scheduled, completed, partial, and failed runs by date', () => {
        const summary = summarizeDeliveryRuns([
            run('PLANNED', '2026-12-10'),
            run('READY', '2026-12-10'),
            run('IN_TRANSIT', '2026-12-09'),
            run('COMPLETED', '2026-12-09'),
            run('PARTIALLY_COMPLETED', '2026-12-08'),
            run('FAILED', '2026-12-08'),
            run('CANCELLED', '2026-12-08'),
        ]);

        expect(summary.counts).toEqual({
            scheduled: 2,
            inTransit: 1,
            completed: 1,
            partial: 1,
            failed: 1,
        });
        expect(summary.byDate).toEqual([
            ['2026-12-10', { scheduled: 2, inTransit: 0, completed: 0, partial: 0, failed: 0 }],
            ['2026-12-09', { scheduled: 0, inTransit: 1, completed: 1, partial: 0, failed: 0 }],
            ['2026-12-08', { scheduled: 0, inTransit: 0, completed: 0, partial: 1, failed: 1 }],
        ]);
    });
});

describe('JMD delivery cost arithmetic', () => {
    it('sums arbitrary precision decimal strings without floating point rounding', () => {
        expect(sumJmdAmounts(['10.25', '0.10', '999999999999999999999999999999.99'])).toBe(
            '1000000000000000000000000000010.34',
        );
        expect(formatJmdCents(BigInt(0))).toBe('0.00');
    });
});
