import {
    DELIVERY_METHODS,
    DELIVERY_ACKNOWLEDGEMENT_RESULTS,
    DELIVERY_EVENT_ACTIONS,
    DELIVERY_STATUSES,
    DELIVERY_TIME_ZONE,
    DELIVERY_TRANSITION_ACTIONS,
    INVENTORY_UNITS,
    type AssignDeliveryRunInput,
    type RescheduleDeliveryRunInput,
    type CreateDeliveryRunInput,
    type DeliveryEvent,
    type DeliveryLine,
    type DeliveryRun,
    type DeliveryStop,
    type DeliveryStopInput,
    type DeliveryTransitionInput,
    type DeliveryOutcomeInput,
    type DeliveryRunStateInput,
    type CreateDeliveryDriverInput,
    type UpdateDeliveryDriverInput,
    type DeliveryDriverQuery,
    type CreateDeliveryVehicleInput,
    type UpdateDeliveryVehicleInput,
    type DeliveryVehicleQuery,
    type DeliveryRunExpense,
    type DeliveryRunExpensesResponse,
    type DeliveryRunExpenseLinkResponse,
} from '@ancastle/types';
import { z } from 'zod';
import { idempotencyKeySchema, poultrySalesQuantitySchema, salesQuantitySchema } from './sales.js';
import { resourceIdSchema } from './organization-farm.js';
import { paginationMetaSchema, paginationQuerySchema } from './pagination.js';
import { activeStatusQuerySchema } from './pagination.js';

const id = resourceIdSchema;
const version = z.number().int().min(1).max(2_147_483_647);
const reason = z.string().trim().min(1).max(500);
const acknowledgementResult = z.enum(DELIVERY_ACKNOWLEDGEMENT_RESULTS);
const jamaicaDate = z.iso.date().refine((value) => value >= '0001-01-01', 'Invalid year');
/** Schedules use 24-hour Jamaican local wall time, without seconds or caller-set zones. */
const jamaicaTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const address = z.string().trim().min(1).max(500);
const instructions = z.string().trim().max(500);

export const deliveryMethodSchema = z.enum(DELIVERY_METHODS);
export const deliveryStatusSchema = z.enum(DELIVERY_STATUSES);
export const deliveryTransitionActionSchema = z.enum(DELIVERY_TRANSITION_ACTIONS);
export const deliveryTimeZoneSchema = z.literal(DELIVERY_TIME_ZONE);

export const deliveryQuantityLineSchema = z
    .object({
        orderLineId: id,
        quantity: salesQuantitySchema,
        unit: z.enum(INVENTORY_UNITS),
    })
    .strict()
    .superRefine((line, ctx) => {
        if (line.unit === 'EACH' && !poultrySalesQuantitySchema.safeParse(line.quantity).success) {
            ctx.addIssue({
                code: 'custom',
                path: ['quantity'],
                message: 'EACH quantities must be positive whole birds within range',
            });
        }
    });

const deliveryLines = z
    .array(deliveryQuantityLineSchema)
    .min(1)
    .max(100)
    .superRefine((lines, ctx) => {
        const ids = lines.map((line) => line.orderLineId.toLowerCase());
        if (new Set(ids).size !== ids.length) {
            ctx.addIssue({ code: 'custom', message: 'Order lines must be unique' });
        }
    });

const deliveryOutcomeLines = z
    .array(deliveryQuantityLineSchema.extend({ flockId: id.optional() }).strict())
    .min(1)
    .max(100)
    .superRefine((lines, ctx) => {
        const keys = lines.map(
            (line) =>
                `${line.orderLineId.toLowerCase()}:${line.flockId?.toLowerCase() ?? 'produce'}`,
        );
        if (new Set(keys).size !== keys.length) {
            ctx.addIssue({ code: 'custom', message: 'Duplicate delivered source allocation' });
        }
    });

const deliveryStopFields = {
    orderId: id,
    scheduledTime: jamaicaTime,
    deliveryInstructions: instructions.nullable(),
    lines: deliveryLines,
};

export const deliveryStopInputSchema = z.discriminatedUnion('method', [
    z
        .object({
            ...deliveryStopFields,
            method: z.literal('DELIVERY'),
            deliveryAddress: address,
        })
        .strict(),
    z
        .object({
            ...deliveryStopFields,
            method: z.literal('PICKUP'),
            deliveryAddress: z.null(),
        })
        .strict(),
]) satisfies z.ZodType<DeliveryStopInput>;

export const createDeliveryRunSchema = z
    .object({
        /** A selector only; API authorization must independently verify farm access. */
        farmId: id,
        scheduledDate: jamaicaDate,
        stops: z.array(deliveryStopInputSchema).min(1).max(50),
    })
    .strict()
    .superRefine((run, ctx) => {
        const orderIds = run.stops.map((stop) => stop.orderId.toLowerCase());
        if (new Set(orderIds).size !== orderIds.length) {
            ctx.addIssue({
                code: 'custom',
                path: ['stops'],
                message: 'Orders must be unique per run',
            });
        }
    }) satisfies z.ZodType<CreateDeliveryRunInput>;

export const assignDeliveryRunSchema = z
    .object({ driverId: id, vehicleId: id.nullable(), expectedVersion: version })
    .strict() satisfies z.ZodType<AssignDeliveryRunInput>;

export const rescheduleDeliveryRunSchema = z
    .object({ scheduledDate: jamaicaDate, expectedVersion: version })
    .strict() satisfies z.ZodType<RescheduleDeliveryRunInput>;

export const deliveryTransitionSchema = z.discriminatedUnion('action', [
    z.object({ action: z.literal('READY'), expectedVersion: version }).strict(),
    z.object({ action: z.literal('DISPATCH'), expectedVersion: version }).strict(),
    z
        .object({
            action: z.literal('COMPLETE'),
            expectedVersion: version,
            deliveredLines: deliveryOutcomeLines,
            recipientAcknowledgement: acknowledgementResult,
        })
        .strict(),
    z
        .object({
            action: z.literal('PARTIAL'),
            expectedVersion: version,
            deliveredLines: deliveryOutcomeLines,
            reason,
            recipientAcknowledgement: acknowledgementResult,
        })
        .strict(),
    z.object({ action: z.literal('FAIL'), expectedVersion: version, reason }).strict(),
    z.object({ action: z.literal('CANCEL'), expectedVersion: version, reason }).strict(),
]) satisfies z.ZodType<DeliveryTransitionInput>;

export const deliveryRunStateSchema = z
    .object({ action: z.enum(['READY', 'DISPATCH']), expectedVersion: version })
    .strict() satisfies z.ZodType<DeliveryRunStateInput>;

export const deliveryOutcomeSchema = z.discriminatedUnion('action', [
    z
        .object({
            action: z.literal('COMPLETE'),
            expectedVersion: version,
            deliveredLines: deliveryOutcomeLines,
            recipientAcknowledgement: acknowledgementResult,
        })
        .strict(),
    z
        .object({
            action: z.literal('PARTIAL'),
            expectedVersion: version,
            deliveredLines: deliveryOutcomeLines,
            reason,
            recipientAcknowledgement: acknowledgementResult,
        })
        .strict(),
    z.object({ action: z.literal('FAIL'), expectedVersion: version, reason }).strict(),
]) satisfies z.ZodType<DeliveryOutcomeInput>;

export const deliveryCancelSchema = z
    .object({ action: z.literal('CANCEL'), expectedVersion: version, reason })
    .strict();
export const deliveryExpectedVersionQuerySchema = z
    .object({
        expectedVersion: z.coerce.number().int().min(1).max(2_147_483_647),
    })
    .strict();

export const deliveryRequestHeadersSchema = z
    .object({ 'idempotency-key': idempotencyKeySchema })
    .strict();

export const deliveryRunQuerySchema = paginationQuerySchema
    .extend({
        farmId: id.optional(),
        status: deliveryStatusSchema.optional(),
        method: deliveryMethodSchema.optional(),
        driverId: id.optional(),
        scheduledDateFrom: jamaicaDate.optional(),
        scheduledDateTo: jamaicaDate.optional(),
    })
    .strict()
    .superRefine((query, ctx) => {
        if (
            query.scheduledDateFrom &&
            query.scheduledDateTo &&
            query.scheduledDateFrom > query.scheduledDateTo
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['scheduledDateTo'],
                message: 'End date must be on or after start date',
            });
        }
    });

export const deliveryEventQuerySchema = paginationQuerySchema.strict();

export const deliveryLineSchema = z
    .object({
        orderLineId: id,
        plannedQuantity: salesQuantitySchema,
        deliveredQuantity: salesQuantitySchema.or(z.literal('0')),
        unit: z.enum(INVENTORY_UNITS),
        fulfilmentLineIds: z.array(id).max(100),
    })
    .strict()
    .superRefine((line, ctx) => {
        if (
            line.unit === 'EACH' &&
            (!poultrySalesQuantitySchema.safeParse(line.plannedQuantity).success ||
                (line.deliveredQuantity !== '0' &&
                    !poultrySalesQuantitySchema.safeParse(line.deliveredQuantity).success))
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['plannedQuantity'],
                message: 'EACH quantities must be whole birds within range',
            });
        }
        if (line.deliveredQuantity !== '0') {
            const planned = BigInt(line.plannedQuantity.replace('.', '').padEnd(18, '0'));
            const delivered = BigInt(line.deliveredQuantity.replace('.', '').padEnd(18, '0'));
            if (delivered > planned) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['deliveredQuantity'],
                    message: 'Delivered quantity cannot exceed planned quantity',
                });
            }
        }
        if (
            new Set(line.fulfilmentLineIds.map((lineId) => lineId.toLowerCase())).size !==
            line.fulfilmentLineIds.length
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['fulfilmentLineIds'],
                message: 'Fulfilment references must be unique',
            });
        }
        if ((line.deliveredQuantity === '0') !== (line.fulfilmentLineIds.length === 0)) {
            ctx.addIssue({
                code: 'custom',
                path: ['fulfilmentLineIds'],
                message: 'Fulfilment references must match the delivered quantity',
            });
        }
    });

export const deliveryStopSchema = z
    .discriminatedUnion('method', [
        z
            .object({
                id,
                orderId: id,
                method: z.literal('DELIVERY'),
                status: deliveryStatusSchema,
                scheduledTime: jamaicaTime,
                deliveryAddress: address,
                deliveryInstructions: instructions.nullable(),
                lines: z.array(deliveryLineSchema).min(1).max(100),
            })
            .strict(),
        z
            .object({
                id,
                orderId: id,
                method: z.literal('PICKUP'),
                status: deliveryStatusSchema,
                scheduledTime: jamaicaTime,
                deliveryAddress: z.null(),
                deliveryInstructions: instructions.nullable(),
                lines: z.array(deliveryLineSchema).min(1).max(100),
            })
            .strict(),
    ])
    .superRefine((stop, ctx) => {
        if (
            new Set(stop.lines.map((line) => line.orderLineId.toLowerCase())).size !==
            stop.lines.length
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['lines'],
                message: 'Order lines must be unique',
            });
        }
    }) satisfies z.ZodType<DeliveryStop>;

export const deliveryRunSchema = z
    .object({
        id,
        farmId: id,
        scheduledDate: jamaicaDate,
        status: deliveryStatusSchema,
        assignedDriverId: id.nullable(),
        assignedVehicleId: id.nullable(),
        version,
        stops: z.array(deliveryStopSchema).min(1).max(50),
        createdAt: z.iso.datetime({ offset: true }),
        updatedAt: z.iso.datetime({ offset: true }),
    })
    .strict()
    .superRefine((run, ctx) => {
        if (new Set(run.stops.map((stop) => stop.id.toLowerCase())).size !== run.stops.length) {
            ctx.addIssue({ code: 'custom', path: ['stops'], message: 'Stop IDs must be unique' });
        }
        if (
            new Set(run.stops.map((stop) => stop.orderId.toLowerCase())).size !== run.stops.length
        ) {
            ctx.addIssue({
                code: 'custom',
                path: ['stops'],
                message: 'Orders must be unique per run',
            });
        }
    }) satisfies z.ZodType<DeliveryRun>;

export const deliveryEventSchema = z
    .object({
        id,
        runId: id,
        stopId: id.nullable(),
        action: z.enum(DELIVERY_EVENT_ACTIONS),
        fromStatus: deliveryStatusSchema.nullable(),
        toStatus: deliveryStatusSchema,
        actorUserId: id,
        reason: z.string().trim().max(500).nullable(),
        recipientAcknowledgement: acknowledgementResult.nullable(),
        recipientAcknowledgedAt: z.iso.datetime({ offset: true }).nullable(),
        createdAt: z.iso.datetime({ offset: true }),
    })
    .strict() satisfies z.ZodType<DeliveryEvent>;

const collection = <T extends z.ZodType>(schema: T) =>
    z.object({ data: z.array(schema).max(100), meta: paginationMetaSchema }).strict();
const resource = <T extends z.ZodType>(schema: T) => z.object({ data: schema }).strict();
export const deliveryRunResponseSchema = resource(deliveryRunSchema);
export const deliveryRunListResponseSchema = collection(deliveryRunSchema);
const exactJmdAmount = z.string().regex(/^(?:0|[1-9]\d*)\.\d{2}$/);
export const linkDeliveryRunExpenseSchema = z.object({ expenseId: id }).strict();
export const deliveryRunExpenseSchema = z
    .object({
        expenseId: id,
        categoryId: id,
        categoryName: z.string().min(1),
        occurredOn: jamaicaDate,
        amount: exactJmdAmount,
        currency: z.literal('JMD'),
        description: z.string(),
        linkedByMembershipId: id,
        linkedAt: z.iso.datetime({ offset: true }),
    })
    .strict() satisfies z.ZodType<DeliveryRunExpense>;
export const deliveryRunExpenseLinkResponseSchema = resource(
    deliveryRunExpenseSchema,
) satisfies z.ZodType<DeliveryRunExpenseLinkResponse>;
export const deliveryRunExpensesResponseSchema = z
    .object({
        data: z
            .object({
                runId: id,
                currency: z.literal('JMD'),
                total: exactJmdAmount,
                expenses: z.array(deliveryRunExpenseSchema),
            })
            .strict(),
    })
    .strict() satisfies z.ZodType<DeliveryRunExpensesResponse>;
export const deliveryEventListResponseSchema = collection(deliveryEventSchema);

const directoryQuery = paginationQuerySchema.extend({
    search: z.string().trim().min(1).max(80).optional(),
    isActive: activeStatusQuerySchema.optional(),
    isAvailable: activeStatusQuerySchema.optional(),
});

export const deliveryDriverQuerySchema =
    directoryQuery.strict() satisfies z.ZodType<DeliveryDriverQuery>;
export const createDeliveryDriverSchema = z
    .object({ userId: id })
    .strict() satisfies z.ZodType<CreateDeliveryDriverInput>;
export const updateDeliveryDriverSchema = z
    .object({ isActive: z.boolean().optional(), isAvailable: z.boolean().optional() })
    .strict()
    .refine(
        (input) => Object.keys(input).length > 0,
        'Provide at least one field',
    ) satisfies z.ZodType<UpdateDeliveryDriverInput>;
export const deliveryDriverSchema = z
    .object({
        userId: id,
        displayName: z.string().nullable(),
        isAvailable: z.boolean(),
        isActive: z.boolean(),
        membershipActive: z.boolean(),
        createdAt: z.iso.datetime({ offset: true }),
        updatedAt: z.iso.datetime({ offset: true }),
    })
    .strict();
export const deliveryDriverResponseSchema = resource(deliveryDriverSchema);
export const deliveryDriverListResponseSchema = collection(deliveryDriverSchema);

const registrationCode = z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[a-zA-Z0-9][a-zA-Z0-9 -]*$/, 'Use letters, digits, spaces, or hyphens')
    .transform((value) => value.toUpperCase());
const vehicleCapacity = z
    .object({ quantity: salesQuantitySchema, unit: z.enum(INVENTORY_UNITS) })
    .strict()
    .nullable();
const vehicleFields = {
    registrationCode,
    make: z.string().trim().max(80).nullable(),
    model: z.string().trim().max(80).nullable(),
    capacity: vehicleCapacity,
};
export const createDeliveryVehicleSchema = z
    .object({
        registrationCode,
        make: vehicleFields.make.optional(),
        model: vehicleFields.model.optional(),
        capacity: vehicleCapacity.optional(),
    })
    .strict() satisfies z.ZodType<CreateDeliveryVehicleInput>;
export const updateDeliveryVehicleSchema = z
    .object({
        registrationCode: registrationCode.optional(),
        make: vehicleFields.make.optional(),
        model: vehicleFields.model.optional(),
        capacity: vehicleCapacity.optional(),
        isActive: z.boolean().optional(),
        isAvailable: z.boolean().optional(),
    })
    .strict()
    .refine(
        (input) => Object.keys(input).length > 0,
        'Provide at least one field',
    ) satisfies z.ZodType<UpdateDeliveryVehicleInput>;
export const deliveryVehicleQuerySchema =
    directoryQuery.strict() satisfies z.ZodType<DeliveryVehicleQuery>;
export const deliveryVehicleSchema = z
    .object({
        id,
        registrationCode,
        make: z.string().nullable(),
        model: z.string().nullable(),
        capacity: z
            .object({ quantity: salesQuantitySchema, unit: z.enum(INVENTORY_UNITS) })
            .strict()
            .nullable(),
        isAvailable: z.boolean(),
        isActive: z.boolean(),
        createdAt: z.iso.datetime({ offset: true }),
        updatedAt: z.iso.datetime({ offset: true }),
    })
    .strict();
export const deliveryVehicleResponseSchema = resource(deliveryVehicleSchema);
export const deliveryVehicleListResponseSchema = collection(deliveryVehicleSchema);

export type DeliveryQuantityLineInput = z.infer<typeof deliveryQuantityLineSchema>;
export type DeliveryRunQuery = z.infer<typeof deliveryRunQuerySchema>;
export type LinkDeliveryRunExpenseInputType = z.infer<typeof linkDeliveryRunExpenseSchema>;
export type DeliveryEventQuery = z.infer<typeof deliveryEventQuerySchema>;
export type RescheduleDeliveryRunInputType = z.infer<typeof rescheduleDeliveryRunSchema>;
export type CreateDeliveryRunInputType = z.infer<typeof createDeliveryRunSchema>;
export type AssignDeliveryRunInputType = z.infer<typeof assignDeliveryRunSchema>;
export type DeliveryTransitionInputType = z.infer<typeof deliveryTransitionSchema>;
export type DeliveryOutcomeInputType = z.infer<typeof deliveryOutcomeSchema>;
export type DeliveryRunStateInputType = z.infer<typeof deliveryRunStateSchema>;
export type DeliveryLineResponse = z.infer<typeof deliveryLineSchema>;
export type CreateDeliveryDriverInputType = z.infer<typeof createDeliveryDriverSchema>;
export type UpdateDeliveryDriverInputType = z.infer<typeof updateDeliveryDriverSchema>;
export type DeliveryDriverQueryType = z.infer<typeof deliveryDriverQuerySchema>;
export type CreateDeliveryVehicleInputType = z.infer<typeof createDeliveryVehicleSchema>;
export type UpdateDeliveryVehicleInputType = z.infer<typeof updateDeliveryVehicleSchema>;
export type DeliveryVehicleQueryType = z.infer<typeof deliveryVehicleQuerySchema>;
