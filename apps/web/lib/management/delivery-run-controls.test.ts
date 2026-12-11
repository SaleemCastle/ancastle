import { randomUUID } from 'node:crypto';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { deriveIdempotencyKey } from './idempotency-key';

vi.mock('../../app/app/delivery-runs/actions', () => ({
    assignDeliveryRunAction: vi.fn(),
    cancelDeliveryRunAction: vi.fn(),
    dispatchDeliveryRunAction: vi.fn(),
    readyDeliveryRunAction: vi.fn(),
    rescheduleDeliveryRunAction: vi.fn(),
    unassignDeliveryRunAction: vi.fn(),
}));

import { DeliveryRunControls } from '../../app/app/delivery-runs/delivery-run-controls';

const ids = {
    organization: randomUUID(),
    farm: randomUUID(),
    run: randomUUID(),
    driver: randomUUID(),
    vehicle: randomUUID(),
};
const run = {
    id: ids.run,
    farmId: ids.farm,
    scheduledDate: '2026-12-11',
    status: 'PLANNED' as const,
    assignedDriverId: null,
    assignedVehicleId: null,
    version: 2,
    stops: [
        {
            id: randomUUID(),
            orderId: randomUUID(),
            method: 'PICKUP' as const,
            status: 'PLANNED' as const,
            scheduledTime: '09:00',
            deliveryAddress: null,
            deliveryInstructions: null,
            lines: [
                {
                    orderLineId: randomUUID(),
                    plannedQuantity: '2',
                    deliveredQuantity: '0',
                    unit: 'EACH' as const,
                    fulfilmentLineIds: [],
                },
            ],
        },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
};

describe('delivery run controls', () => {
    it('derives stable UUID command keys while separating commands', () => {
        const first = deriveIdempotencyKey(`${ids.run}:assign`);
        expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
        expect(deriveIdempotencyKey(`${ids.run}:assign`)).toBe(first);
        expect(deriveIdempotencyKey(`${ids.run}:cancel`)).not.toBe(first);
    });

    it('renders permission-gated assignment, ready, reschedule, and cancellation controls', () => {
        const html = renderToStaticMarkup(
            createElement(DeliveryRunControls, {
                organizationId: ids.organization,
                farmId: ids.farm,
                run,
                commandSeed: randomUUID(),
                drivers: [
                    {
                        userId: ids.driver,
                        displayName: 'Driver One',
                        isAvailable: true,
                        isActive: true,
                        membershipActive: true,
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                    },
                ],
                vehicles: [
                    {
                        id: ids.vehicle,
                        registrationCode: 'TRK-1',
                        make: 'Farm',
                        model: 'Truck',
                        capacity: null,
                        isAvailable: true,
                        isActive: true,
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                    },
                ],
                canManage: true,
                canExecute: true,
            }),
        );
        expect(html).toContain('Available driver');
        expect(html).toContain('Driver One');
        expect(html).toContain('TRK-1');
        expect(html).toContain('Mark ready');
        expect(html).toContain('Reschedule');
        expect(html).toContain('Cancel run');
        expect(html).toContain(ids.organization);
        expect(html).toContain(ids.farm);
    });

    it('keeps staff read-only and hides controls for completed runs', () => {
        const readOnly = renderToStaticMarkup(
            createElement(DeliveryRunControls, {
                organizationId: ids.organization,
                farmId: ids.farm,
                run,
                commandSeed: randomUUID(),
                drivers: [],
                vehicles: [],
                canManage: false,
                canExecute: false,
            }),
        );
        expect(readOnly).not.toContain('Save assignment');
        expect(readOnly).not.toContain('Reschedule');
        const completed = { ...run, status: 'COMPLETED' as const };
        const terminal = renderToStaticMarkup(
            createElement(DeliveryRunControls, {
                organizationId: ids.organization,
                farmId: ids.farm,
                run: completed,
                commandSeed: randomUUID(),
                drivers: [],
                vehicles: [],
                canManage: true,
                canExecute: true,
            }),
        );
        expect(terminal).not.toContain('Save assignment');
        expect(terminal).not.toContain('Cancel run');
        expect(terminal).not.toContain('Dispatch run');
    });
});
