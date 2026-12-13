import {
    NOTIFICATION_CATEGORIES,
    NOTIFICATION_CHANNELS,
    NOTIFICATION_EVENT_TYPES,
    NOTIFICATION_JOB_STATUSES,
    NOTIFICATION_SEVERITIES,
    NOTIFICATION_SOURCE_TYPES,
    type NotificationCategory,
    type NotificationEventType,
    type NotificationEventInput,
    type Notification,
    type NotificationJob,
    type NotificationPreference,
    type NotificationSeverity,
    type NotificationSourceType,
} from '@ancastle/types';
import { z } from 'zod';
import { resourceIdSchema } from './organization-farm.js';
import { paginationMetaSchema, paginationQuerySchema } from './pagination.js';

const instantSchema = z.iso.datetime({ offset: true });

const sourceTypeByEvent = {
    ORDER_CONFIRMED: 'ORDER_EVENT',
    ORDER_CANCELLED: 'ORDER_EVENT',
    ORDER_DELIVERY_REMINDER: 'ORDER_DELIVERY_REMINDER',
    DELIVERY_DISPATCHED: 'DELIVERY_EVENT',
    DELIVERY_COMPLETED: 'DELIVERY_EVENT',
    DELIVERY_PARTIAL: 'DELIVERY_EVENT',
    DELIVERY_FAILED: 'DELIVERY_EVENT',
    DELIVERY_CANCELLED: 'DELIVERY_EVENT',
    DELIVERY_RESCHEDULED: 'DELIVERY_EVENT',
    DELIVERY_OVERDUE_REMINDER: 'DELIVERY_OVERDUE_REMINDER',
    INVOICE_ISSUED: 'INVOICE_LIFECYCLE_EVENT',
    INVOICE_DUE_REMINDER: 'INVOICE_DUE_REMINDER',
    INVOICE_OVERDUE_REMINDER: 'INVOICE_OVERDUE_REMINDER',
    PAYMENT_VERIFIED: 'PAYMENT_LIFECYCLE_EVENT',
    PAYMENT_REVERSED: 'PAYMENT_LIFECYCLE_EVENT',
    EXPENSE_POSTED: 'EXPENSE_LIFECYCLE_EVENT',
    EXPENSE_VOIDED: 'EXPENSE_LIFECYCLE_EVENT',
    EXPENSE_PAYMENT_RECORDED: 'EXPENSE_PAYMENT_EVENT',
    EXPENSE_PAYMENT_REVERSED: 'EXPENSE_PAYMENT_EVENT',
    POULTRY_MORTALITY_RECORDED: 'MORTALITY_EVENT',
    INVENTORY_LOW_STOCK: 'INVENTORY_MOVEMENT',
    FLOCK_MATURITY_DUE: 'FLOCK_REMINDER',
    FLOCK_MORTALITY_THRESHOLD: 'FLOCK_REMINDER',
    FLOCK_FEED_INACTIVITY: 'FLOCK_REMINDER',
} satisfies Record<NotificationEventType, NotificationSourceType>;

const farmScopedEvents = new Set<NotificationEventType>([
    'DELIVERY_DISPATCHED',
    'DELIVERY_COMPLETED',
    'DELIVERY_PARTIAL',
    'DELIVERY_FAILED',
    'DELIVERY_CANCELLED',
    'DELIVERY_RESCHEDULED',
    'DELIVERY_OVERDUE_REMINDER',
    'POULTRY_MORTALITY_RECORDED',
    'INVENTORY_LOW_STOCK',
    'FLOCK_MATURITY_DUE',
    'FLOCK_MORTALITY_THRESHOLD',
    'FLOCK_FEED_INACTIVITY',
]);
const organizationScopedEvents = new Set<NotificationEventType>([
    'ORDER_CONFIRMED',
    'ORDER_CANCELLED',
    'ORDER_DELIVERY_REMINDER',
    'INVOICE_ISSUED',
    'INVOICE_DUE_REMINDER',
    'INVOICE_OVERDUE_REMINDER',
    'PAYMENT_VERIFIED',
    'PAYMENT_REVERSED',
]);
const categoryByEvent = {
    ORDER_CONFIRMED: 'ORDERS',
    ORDER_CANCELLED: 'ORDERS',
    ORDER_DELIVERY_REMINDER: 'ORDERS',
    DELIVERY_DISPATCHED: 'DELIVERY',
    DELIVERY_COMPLETED: 'DELIVERY',
    DELIVERY_PARTIAL: 'DELIVERY',
    DELIVERY_FAILED: 'DELIVERY',
    DELIVERY_CANCELLED: 'DELIVERY',
    DELIVERY_RESCHEDULED: 'DELIVERY',
    DELIVERY_OVERDUE_REMINDER: 'DELIVERY',
    INVOICE_ISSUED: 'INVOICES',
    INVOICE_DUE_REMINDER: 'INVOICES',
    INVOICE_OVERDUE_REMINDER: 'INVOICES',
    PAYMENT_VERIFIED: 'PAYMENTS',
    PAYMENT_REVERSED: 'PAYMENTS',
    EXPENSE_POSTED: 'EXPENSES',
    EXPENSE_VOIDED: 'EXPENSES',
    EXPENSE_PAYMENT_RECORDED: 'EXPENSES',
    EXPENSE_PAYMENT_REVERSED: 'EXPENSES',
    POULTRY_MORTALITY_RECORDED: 'POULTRY',
    INVENTORY_LOW_STOCK: 'INVENTORY',
    FLOCK_MATURITY_DUE: 'POULTRY',
    FLOCK_MORTALITY_THRESHOLD: 'POULTRY',
    FLOCK_FEED_INACTIVITY: 'POULTRY',
} as const satisfies Record<NotificationEventType, NotificationCategory>;
const severityByEvent = {
    ORDER_CONFIRMED: 'ACTION_REQUIRED',
    ORDER_CANCELLED: 'ACTION_REQUIRED',
    ORDER_DELIVERY_REMINDER: 'INFORMATIONAL',
    DELIVERY_DISPATCHED: 'INFORMATIONAL',
    DELIVERY_COMPLETED: 'INFORMATIONAL',
    DELIVERY_PARTIAL: 'ACTION_REQUIRED',
    DELIVERY_FAILED: 'ACTION_REQUIRED',
    DELIVERY_CANCELLED: 'INFORMATIONAL',
    DELIVERY_RESCHEDULED: 'INFORMATIONAL',
    DELIVERY_OVERDUE_REMINDER: 'ACTION_REQUIRED',
    INVOICE_ISSUED: 'INFORMATIONAL',
    INVOICE_DUE_REMINDER: 'INFORMATIONAL',
    INVOICE_OVERDUE_REMINDER: 'INFORMATIONAL',
    PAYMENT_VERIFIED: 'INFORMATIONAL',
    PAYMENT_REVERSED: 'ACTION_REQUIRED',
    EXPENSE_POSTED: 'INFORMATIONAL',
    EXPENSE_VOIDED: 'ACTION_REQUIRED',
    EXPENSE_PAYMENT_RECORDED: 'INFORMATIONAL',
    EXPENSE_PAYMENT_REVERSED: 'ACTION_REQUIRED',
    POULTRY_MORTALITY_RECORDED: 'INFORMATIONAL',
    INVENTORY_LOW_STOCK: 'ACTION_REQUIRED',
    FLOCK_MATURITY_DUE: 'INFORMATIONAL',
    FLOCK_MORTALITY_THRESHOLD: 'INFORMATIONAL',
    FLOCK_FEED_INACTIVITY: 'INFORMATIONAL',
} as const satisfies Record<NotificationEventType, NotificationSeverity>;

/** Trusted internal publisher contract; organizationId/farmId are not request authorization. */
export const notificationEventInputSchema = z
    .object({
        organizationId: resourceIdSchema,
        farmId: resourceIdSchema.nullable(),
        eventType: z.enum(NOTIFICATION_EVENT_TYPES),
        sourceType: z.enum(NOTIFICATION_SOURCE_TYPES),
        sourceId: resourceIdSchema,
        deduplicationKey: z.string().trim().min(1).max(200),
        occurredAt: instantSchema,
    })
    .strict()
    .superRefine((event, context) => {
        if (sourceTypeByEvent[event.eventType] !== event.sourceType) {
            context.addIssue({
                code: 'custom',
                path: ['sourceType'],
                message: 'Source type does not match the notification event',
            });
        }
        if (farmScopedEvents.has(event.eventType) && event.farmId === null) {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'This notification event requires a farm scope',
            });
        }
        if (organizationScopedEvents.has(event.eventType) && event.farmId !== null) {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'This notification event is organization scoped',
            });
        }
    }) satisfies z.ZodType<NotificationEventInput>;

export const notificationSourceReferenceSchema = z
    .object({ type: z.enum(NOTIFICATION_SOURCE_TYPES), id: resourceIdSchema })
    .strict();

export const notificationSchema = z
    .object({
        id: resourceIdSchema,
        farmId: resourceIdSchema.nullable(),
        category: z.enum(NOTIFICATION_CATEGORIES),
        eventType: z.enum(NOTIFICATION_EVENT_TYPES),
        severity: z.enum(NOTIFICATION_SEVERITIES),
        channel: z.enum(NOTIFICATION_CHANNELS),
        source: notificationSourceReferenceSchema,
        occurredAt: instantSchema,
        createdAt: instantSchema,
        readAt: instantSchema.nullable(),
        archivedAt: instantSchema.nullable(),
        expiresAt: instantSchema,
    })
    .strict()
    .superRefine((notification, context) => {
        if (sourceTypeByEvent[notification.eventType] !== notification.source.type) {
            context.addIssue({
                code: 'custom',
                path: ['source', 'type'],
                message: 'Source type does not match the notification event',
            });
        }
        if (severityByEvent[notification.eventType] !== notification.severity) {
            context.addIssue({
                code: 'custom',
                path: ['severity'],
                message: 'Severity does not match the notification event',
            });
        }
        if (categoryByEvent[notification.eventType] !== notification.category) {
            context.addIssue({
                code: 'custom',
                path: ['category'],
                message: 'Category does not match the notification event',
            });
        }
        if (severityByEvent[notification.eventType] !== notification.severity) {
            context.addIssue({
                code: 'custom',
                path: ['severity'],
                message: 'Severity does not match the notification event',
            });
        }
        if (farmScopedEvents.has(notification.eventType) && notification.farmId === null) {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'This notification requires a farm scope',
            });
        }
        if (organizationScopedEvents.has(notification.eventType) && notification.farmId !== null) {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'This notification is organization scoped',
            });
        }
    }) satisfies z.ZodType<Notification>;

export const notificationQuerySchema = paginationQuerySchema
    .extend({
        unreadOnly: z
            .enum(['true', 'false'])
            .default('false')
            .transform((value) => value === 'true'),
        category: z.enum(NOTIFICATION_CATEGORIES).optional(),
    })
    .strict();

export type NotificationQuery = z.infer<typeof notificationQuerySchema>;

export const notificationCategorySchema = z.enum(NOTIFICATION_CATEGORIES);

export const notificationListResponseSchema = z
    .object({
        data: z.array(notificationSchema),
        meta: paginationMetaSchema,
    })
    .strict();

export const notificationResponseSchema = z.object({ data: notificationSchema }).strict();

export const notificationUnreadCountResponseSchema = z
    .object({
        data: z.object({ unreadCount: z.number().int().nonnegative() }).strict(),
    })
    .strict();

export const notificationBulkReadResponseSchema = z
    .object({
        data: z.object({ updatedCount: z.number().int().nonnegative() }).strict(),
    })
    .strict();

export const notificationReadCommandSchema = z.object({}).strict();

export const notificationPreferenceSchema = z
    .object({
        category: z.enum(NOTIFICATION_CATEGORIES),
        inAppEnabled: z.boolean(),
        updatedAt: instantSchema.nullable(),
    })
    .strict() satisfies z.ZodType<NotificationPreference>;

export const notificationPreferenceListResponseSchema = z
    .object({
        data: z.array(notificationPreferenceSchema),
    })
    .strict();

export const notificationPreferenceResponseSchema = z
    .object({ data: notificationPreferenceSchema })
    .strict();

/** Missing preference rows use the approved default: enabled. */
export const updateNotificationPreferenceSchema = z.object({ inAppEnabled: z.boolean() }).strict();
export type UpdateNotificationPreferenceInput = z.infer<typeof updateNotificationPreferenceSchema>;

export const notificationJobSchema = z
    .object({
        id: resourceIdSchema,
        organizationId: resourceIdSchema,
        farmId: resourceIdSchema.nullable(),
        eventType: z.enum(NOTIFICATION_EVENT_TYPES),
        severity: z.enum(NOTIFICATION_SEVERITIES),
        sourceType: z.enum(NOTIFICATION_SOURCE_TYPES),
        sourceId: resourceIdSchema,
        deduplicationKey: z.string().min(1).max(200),
        occurredAt: instantSchema,
        status: z.enum(NOTIFICATION_JOB_STATUSES),
        attemptCount: z.number().int().nonnegative(),
        availableAt: instantSchema,
        lockedUntil: instantSchema.nullable(),
        processedAt: instantSchema.nullable(),
        lastFailureCode: z.string().max(80).nullable(),
        createdAt: instantSchema,
    })
    .strict()
    .superRefine((job, context) => {
        if (sourceTypeByEvent[job.eventType] !== job.sourceType) {
            context.addIssue({
                code: 'custom',
                path: ['sourceType'],
                message: 'Source type does not match the notification event',
            });
        }
        if (severityByEvent[job.eventType] !== job.severity) {
            context.addIssue({
                code: 'custom',
                path: ['severity'],
                message: 'Severity does not match the notification event',
            });
        }
        if (farmScopedEvents.has(job.eventType) && job.farmId === null) {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'This notification job requires a farm scope',
            });
        }
        if (organizationScopedEvents.has(job.eventType) && job.farmId !== null) {
            context.addIssue({
                code: 'custom',
                path: ['farmId'],
                message: 'This notification job is organization scoped',
            });
        }
    }) satisfies z.ZodType<NotificationJob>;

