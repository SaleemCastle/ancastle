import { describe, expect, it } from 'vitest';
import {
    assignDeliveryRunSchema,
    createDeliveryRunSchema,
    deliveryEventSchema,
    deliveryRequestHeadersSchema,
    deliveryRunQuerySchema,
    deliveryRunSchema,
    deliveryTransitionSchema,
    deliveryOutcomeSchema,
    deliveryRunStateSchema,
    deliveryCancelSchema,
    deliveryExpectedVersionQuerySchema,
    rescheduleDeliveryRunSchema,
    createDeliveryDriverSchema,
    updateDeliveryDriverSchema,
    deliveryDriverQuerySchema,
    createDeliveryVehicleSchema,
    updateDeliveryVehicleSchema,
    deliveryVehicleQuerySchema,
} from './delivery.js';

const farmId = '123e4567-e89b-42d3-a456-426614174000';
const orderId = '123e4567-e89b-42d3-a456-426614174001';
const lineId = '123e4567-e89b-42d3-a456-426614174002';

const validRun = {
    farmId,
    scheduledDate: '2026-12-07',
    stops: [
        {
            orderId,
            method: 'DELIVERY',
            scheduledTime: '09:30',
            deliveryAddress: '12 Market Road, Kingston',
            deliveryInstructions: null,
            lines: [{ orderLineId: lineId, quantity: '2.500', unit: 'KG' }],
        },
    ],
};

describe('delivery contracts', () => {
    it('validates strict organization driver directory commands and filters', () => {
        expect(createDeliveryDriverSchema.safeParse({ userId: lineId }).success).toBe(true);
        expect(
            createDeliveryDriverSchema.safeParse({ userId: lineId, role: 'DRIVER' }).success,
        ).toBe(false);
        expect(updateDeliveryDriverSchema.safeParse({ isAvailable: false }).success).toBe(true);
        expect(updateDeliveryDriverSchema.safeParse({}).success).toBe(false);
        expect(deliveryDriverQuerySchema.parse({ page: '2', isActive: 'false' })).toMatchObject({
            page: 2,
            isActive: false,
        });
    });

    it('validates exact optional vehicle capacity and bounded registration identity', () => {
        const vehicle = {
            registrationCode: '  ab-123  ',
            make: null,
            model: 'Flatbed',
            capacity: { quantity: '1200.125', unit: 'KG' },
        };
        expect(createDeliveryVehicleSchema.parse(vehicle).registrationCode).toBe('AB-123');
        expect(
            createDeliveryVehicleSchema.safeParse({
                ...vehicle,
                capacity: { quantity: '0', unit: 'KG' },
            }).success,
        ).toBe(false);
        expect(updateDeliveryVehicleSchema.safeParse({ capacity: null }).success).toBe(true);
        expect(updateDeliveryVehicleSchema.safeParse({ organizationId: lineId }).success).toBe(
            false,
        );
        expect(deliveryVehicleQuerySchema.parse({ isAvailable: 'true' }).isAvailable).toBe(true);
    });

    it('accepts strict delivery and pickup schedules using Jamaica local date/time', () => {
        const result = createDeliveryRunSchema.parse({
            ...validRun,
            stops: [
                ...validRun.stops,
                {
                    orderId: '123e4567-e89b-42d3-a456-426614174003',
                    method: 'PICKUP',
                    scheduledTime: '13:05',
                    deliveryAddress: null,
                    deliveryInstructions: 'Collect at office',
                    lines: [{ orderLineId: lineId, quantity: '3.25', unit: 'KG' }],
                },
            ],
        });

        expect(result.stops[0]?.lines[0]?.quantity).toBe('2.5');
        expect(result.stops[1]?.deliveryAddress).toBeNull();
    });

    it('validates exact delivery outcome lines and state commands', () => {
        expect(deliveryRunStateSchema.parse({ action: 'DISPATCH', expectedVersion: 2 })).toEqual({
            action: 'DISPATCH',
            expectedVersion: 2,
        });
        expect(
            deliveryOutcomeSchema.safeParse({
                action: 'PARTIAL',
                expectedVersion: 2,
                reason: 'Customer accepted the available quantity',
                recipientAcknowledgement: 'UNAVAILABLE',
                deliveredLines: [{ orderLineId: lineId, quantity: '1.125', unit: 'KG' }],
            }).success,
        ).toBe(true);
        expect(
            deliveryOutcomeSchema.safeParse({
                action: 'FAIL',
                expectedVersion: 2,
                reason: 'Customer unavailable',
                extra: true,
            }).success,
        ).toBe(false);
        expect(
            deliveryOutcomeSchema.safeParse({
                action: 'COMPLETE',
                expectedVersion: 2,
                recipientAcknowledgement: 'ACKNOWLEDGED',
                deliveredLines: [{ orderLineId: lineId, quantity: '1.1234', unit: 'KG' }],
            }).success,
        ).toBe(false);
        expect(
            deliveryOutcomeSchema.safeParse({
                action: 'COMPLETE',
                expectedVersion: 2,
                deliveredLines: [{ orderLineId: lineId, quantity: '1', unit: 'KG' }],
            }).success,
        ).toBe(false);
        expect(
            deliveryTransitionSchema.safeParse({
                action: 'COMPLETE',
                expectedVersion: 2,
                recipientAcknowledgement: 'ACKNOWLEDGED',
                deliveredLines: [
                    { orderLineId: lineId, quantity: '1', unit: 'KG', flockId: farmId },
                ],
            }).success,
        ).toBe(true);
    });

    it('rejects client-authoritative ownership and unknown contract fields', () => {
        expect(
            createDeliveryRunSchema.safeParse({ ...validRun, organizationId: farmId }).success,
        ).toBe(false);
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [{ ...validRun.stops[0], actorUserId: farmId }],
            }).success,
        ).toBe(false);
    });

    it('requires valid Jamaican calendar dates and 24-hour local times without an override timezone', () => {
        expect(
            createDeliveryRunSchema.safeParse({ ...validRun, scheduledDate: '2026-02-30' }).success,
        ).toBe(false);
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [{ ...validRun.stops[0], scheduledTime: '24:00' }],
            }).success,
        ).toBe(false);
        expect(
            createDeliveryRunSchema.safeParse({ ...validRun, timeZone: 'America/New_York' })
                .success,
        ).toBe(false);
    });

    it('requires a destination address for deliveries and no destination address for pickup', () => {
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [{ ...validRun.stops[0], deliveryAddress: null }],
            }).success,
        ).toBe(false);
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [{ ...validRun.stops[0], method: 'PICKUP' }],
            }).success,
        ).toBe(false);
    });

    it('accepts exact decimal quantities but rejects fractional EACH and excessive precision', () => {
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [
                    {
                        ...validRun.stops[0],
                        lines: [{ orderLineId: lineId, quantity: '2', unit: 'EACH' }],
                    },
                ],
            }).success,
        ).toBe(true);
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [
                    {
                        ...validRun.stops[0],
                        lines: [{ orderLineId: lineId, quantity: '2.5', unit: 'EACH' }],
                    },
                ],
            }).success,
        ).toBe(false);
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [
                    {
                        ...validRun.stops[0],
                        lines: [{ orderLineId: lineId, quantity: '2.1234', unit: 'KG' }],
                    },
                ],
            }).success,
        ).toBe(false);
    });

    it('rejects repeated orders or repeated order lines within a run', () => {
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [...validRun.stops, ...validRun.stops],
            }).success,
        ).toBe(false);
        expect(
            createDeliveryRunSchema.safeParse({
                ...validRun,
                stops: [
                    {
                        ...validRun.stops[0],
                        lines: [
                            ...validRun.stops[0].lines,
                            { orderLineId: lineId.toUpperCase(), quantity: '1', unit: 'KG' },
                        ],
                    },
                ],
            }).success,
        ).toBe(false);
    });

    it('validates assignment authority selectors and version without accepting ownership claims', () => {
        expect(
            assignDeliveryRunSchema.safeParse({
                driverId: farmId,
                vehicleId: null,
                expectedVersion: 1,
            }).success,
        ).toBe(true);
        expect(
            assignDeliveryRunSchema.safeParse({
                driverId: farmId,
                vehicleId: null,
                expectedVersion: 1,
                organizationId: orderId,
            }).success,
        ).toBe(false);
        expect(deliveryRequestHeadersSchema.safeParse({ 'idempotency-key': orderId }).success).toBe(
            true,
        );
    });

    it('validates state commands and requires quantities/reasons for relevant outcomes', () => {
        expect(
            deliveryTransitionSchema.safeParse({ action: 'READY', expectedVersion: 1 }).success,
        ).toBe(true);
        expect(
            deliveryTransitionSchema.safeParse({
                action: 'PARTIAL',
                expectedVersion: 1,
                deliveredLines: [{ orderLineId: lineId, quantity: '1', unit: 'KG' }],
                reason: 'One item unavailable',
                recipientAcknowledgement: 'UNAVAILABLE',
            }).success,
        ).toBe(true);
        expect(
            deliveryTransitionSchema.safeParse({
                action: 'PARTIAL',
                expectedVersion: 1,
                deliveredLines: [],
                reason: 'No quantity received',
            }).success,
        ).toBe(false);
        expect(
            deliveryTransitionSchema.safeParse({ action: 'FAIL', expectedVersion: 1 }).success,
        ).toBe(false);
    });

    it('requires a positive version for rescheduling, unassignment, and cancellation', () => {
        expect(
            rescheduleDeliveryRunSchema.safeParse({
                scheduledDate: '2026-12-08',
                expectedVersion: 1,
            }).success,
        ).toBe(true);
        expect(
            rescheduleDeliveryRunSchema.safeParse({
                scheduledDate: '2026-12-08',
                expectedVersion: 0,
            }).success,
        ).toBe(false);
        expect(deliveryExpectedVersionQuerySchema.safeParse({ expectedVersion: '4' }).success).toBe(
            true,
        );
        expect(
            deliveryExpectedVersionQuerySchema.safeParse({ expectedVersion: 'bad' }).success,
        ).toBe(false);
        expect(
            deliveryCancelSchema.safeParse({
                action: 'CANCEL',
                expectedVersion: 2,
                reason: 'Customer request',
            }).success,
        ).toBe(true);
        expect(
            deliveryCancelSchema.safeParse({ action: 'CANCEL', expectedVersion: 2 }).success,
        ).toBe(false);
    });

    it('validates inclusive date filters in ascending order', () => {
        expect(
            deliveryRunQuerySchema.safeParse({
                scheduledDateFrom: '2026-12-01',
                scheduledDateTo: '2026-12-07',
            }).success,
        ).toBe(true);
        expect(
            deliveryRunQuerySchema.safeParse({
                scheduledDateFrom: '2026-12-08',
                scheduledDateTo: '2026-12-07',
            }).success,
        ).toBe(false);
    });

    it('rejects responses where handed-over quantity exceeds the planned quantity', () => {
        const response = {
            id: orderId,
            farmId,
            scheduledDate: '2026-12-07',
            status: 'COMPLETED',
            assignedDriverId: null,
            assignedVehicleId: null,
            version: 2,
            stops: [
                {
                    id: lineId,
                    orderId,
                    method: 'DELIVERY',
                    status: 'COMPLETED',
                    scheduledTime: '09:30',
                    deliveryAddress: '12 Market Road, Kingston',
                    deliveryInstructions: null,
                    lines: [
                        {
                            orderLineId: farmId,
                            plannedQuantity: '1',
                            deliveredQuantity: '2',
                            unit: 'KG',
                            fulfilmentLineIds: [farmId],
                        },
                    ],
                },
            ],
            createdAt: '2026-12-07T14:00:00Z',
            updatedAt: '2026-12-07T14:00:00Z',
        };
        expect(deliveryRunSchema.safeParse(response).success).toBe(false);
    });

    it('requires unique fulfilment references for positive delivered quantities', () => {
        const response = {
            id: orderId,
            farmId,
            scheduledDate: '2026-12-07',
            status: 'COMPLETED',
            assignedDriverId: null,
            assignedVehicleId: null,
            version: 2,
            stops: [
                {
                    id: lineId,
                    orderId,
                    method: 'DELIVERY',
                    status: 'COMPLETED',
                    scheduledTime: '09:30',
                    deliveryAddress: '12 Market Road, Kingston',
                    deliveryInstructions: null,
                    lines: [
                        {
                            orderLineId: farmId,
                            plannedQuantity: '2',
                            deliveredQuantity: '1',
                            unit: 'KG',
                            fulfilmentLineIds: [farmId, farmId.toUpperCase()],
                        },
                    ],
                },
            ],
            createdAt: '2026-12-07T14:00:00Z',
            updatedAt: '2026-12-07T14:00:00Z',
        };
        expect(deliveryRunSchema.safeParse(response).success).toBe(false);
        response.stops[0]!.lines[0]!.fulfilmentLineIds = [];
        expect(deliveryRunSchema.safeParse(response).success).toBe(false);
    });

    it('validates run and stop audit events without accepting caller scope fields', () => {
        const event = {
            id: farmId,
            runId: orderId,
            stopId: null,
            action: 'CREATED',
            fromStatus: null,
            toStatus: 'PLANNED',
            actorUserId: farmId,
            reason: null,
            recipientAcknowledgement: null,
            recipientAcknowledgedAt: null,
            createdAt: '2026-12-07T14:00:00Z',
        };
        expect(deliveryEventSchema.safeParse(event).success).toBe(true);
        expect(deliveryEventSchema.safeParse({ ...event, stopId: orderId }).success).toBe(true);
        expect(deliveryEventSchema.safeParse({ ...event, organizationId: orderId }).success).toBe(
            false,
        );
    });
});
