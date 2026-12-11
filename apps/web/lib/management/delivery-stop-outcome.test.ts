import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DeliveryRun } from '@ancastle/types';

vi.mock('../../app/app/delivery-runs/actions', () => ({
    recordDeliveryOutcomeAction: vi.fn(),
}));

import { DeliveryStopOutcome } from '../../app/app/delivery-runs/delivery-stop-outcome';

describe('DeliveryStopOutcome', () => {
    it('offers exact handover quantities, pickup acknowledgement, and a failure reason', () => {
        const runId = randomUUID();
        const farmId = randomUUID();
        const stopId = randomUUID();
        const orderLineId = randomUUID();
        const html = renderToStaticMarkup(
            createElement(DeliveryStopOutcome, {
                organizationId: randomUUID(),
                farmId,
                run: {
                    id: runId,
                    farmId,
                    scheduledDate: '2026-12-11',
                    status: 'IN_TRANSIT',
                    assignedDriverId: randomUUID(),
                    assignedVehicleId: null,
                    version: 3,
                    stops: [],
                    createdAt: '2026-12-11T00:00:00.000Z',
                    updatedAt: '2026-12-11T00:00:00.000Z',
                } satisfies DeliveryRun,
                stopId,
                lines: [
                    {
                        orderLineId,
                        label: 'Broiler chicken',
                        remainingQuantity: '12',
                        unit: 'EACH',
                        poultry: true,
                    },
                ],
                flocks: [{ id: randomUUID(), code: 'F-01', name: 'North house' }],
                commandSeed: randomUUID(),
                canPartial: true,
            }),
        );

        expect(html).toContain('Record customer handover');
        expect(html).toContain('Partial delivery');
        expect(html).toContain('Recipient response');
        expect(html).toContain('Select flock');
        expect(html).toContain('name="reason"');
        expect(html).toContain('12');
    });
});
