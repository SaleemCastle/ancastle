export const NOTIFICATION_CATEGORIES = [
    'ORDERS',
    'DELIVERY',
    'INVOICES',
    'PAYMENTS',
    'EXPENSES',
    'POULTRY',
    'INVENTORY',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_EVENT_TYPES = [
    'ORDER_CONFIRMED',
    'ORDER_CANCELLED',
    'ORDER_DELIVERY_REMINDER',
    'DELIVERY_DISPATCHED',
    'DELIVERY_COMPLETED',
    'DELIVERY_PARTIAL',
    'DELIVERY_FAILED',
    'DELIVERY_CANCELLED',
    'DELIVERY_RESCHEDULED',
    'DELIVERY_OVERDUE_REMINDER',
    'INVOICE_ISSUED',
    'INVOICE_DUE_REMINDER',
    'INVOICE_OVERDUE_REMINDER',
    'PAYMENT_VERIFIED',
    'PAYMENT_REVERSED',
    'EXPENSE_POSTED',
    'EXPENSE_VOIDED',
    'EXPENSE_PAYMENT_RECORDED',
    'EXPENSE_PAYMENT_REVERSED',
    'POULTRY_MORTALITY_RECORDED',
    'INVENTORY_LOW_STOCK',
    'FLOCK_MATURITY_DUE',
    'FLOCK_MORTALITY_THRESHOLD',
    'FLOCK_FEED_INACTIVITY',
] as const;

export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export const NOTIFICATION_SEVERITIES = ['INFORMATIONAL', 'ACTION_REQUIRED'] as const;

export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export const NOTIFICATION_CHANNELS = ['IN_APP'] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_JOB_STATUSES = [
    'PENDING',
    'PROCESSING',
    'RETRY',
    'COMPLETED',
    'DEAD',
] as const;

export type NotificationJobStatus = (typeof NOTIFICATION_JOB_STATUSES)[number];

export const NOTIFICATION_SOURCE_TYPES = [
    'ORDER_EVENT',
    'ORDER_DELIVERY_REMINDER',
    'DELIVERY_EVENT',
    'DELIVERY_OVERDUE_REMINDER',
    'INVOICE_LIFECYCLE_EVENT',
    'INVOICE_DUE_REMINDER',
    'INVOICE_OVERDUE_REMINDER',
    'PAYMENT_LIFECYCLE_EVENT',
    'EXPENSE_LIFECYCLE_EVENT',
    'EXPENSE_PAYMENT_EVENT',
    'MORTALITY_EVENT',
    'INVENTORY_MOVEMENT',
    'FLOCK_REMINDER',
] as const;

export type NotificationSourceType = (typeof NOTIFICATION_SOURCE_TYPES)[number];

/** Internal trusted publisher envelope. Tenant scope is server-derived. */
export interface NotificationEventInput {
    organizationId: string;
    farmId: string | null;
    eventType: NotificationEventType;
    sourceType: NotificationSourceType;
    sourceId: string;
    deduplicationKey: string;
    occurredAt: string;
}

export interface NotificationSourceReference {
    type: NotificationSourceType;
    id: string;
}

/** Recipient-scoped in-app projection; tenant and recipient ids stay server-side. */
export interface Notification {
    id: string;
    farmId: string | null;
    category: NotificationCategory;
    eventType: NotificationEventType;
    severity: NotificationSeverity;
    channel: NotificationChannel;
    source: NotificationSourceReference;
    occurredAt: string;
    createdAt: string;
    readAt: string | null;
    archivedAt: string | null;
    expiresAt: string;
}

export interface NotificationPreference {
    category: NotificationCategory;
    inAppEnabled: boolean;
    /** Null indicates the enabled default has not been explicitly saved. */
    updatedAt: string | null;
}

export interface NotificationJob {
    id: string;
    organizationId: string;
    farmId: string | null;
    eventType: NotificationEventType;
    severity: NotificationSeverity;
    sourceType: NotificationSourceType;
    sourceId: string;
    deduplicationKey: string;
    occurredAt: string;
    status: NotificationJobStatus;
    attemptCount: number;
    availableAt: string;
    lockedUntil: string | null;
    processedAt: string | null;
    lastFailureCode: string | null;
    createdAt: string;
}

export interface NotificationResponse {
    data: Notification;
}

export interface NotificationListResponse {
    data: Notification[];
    meta: import('./api.js').PaginationMeta;
}

export interface NotificationUnreadCountResponse {
    data: { unreadCount: number };
}

export interface NotificationBulkReadResponse {
    data: { updatedCount: number };
}

export interface NotificationPreferenceListResponse {
    data: NotificationPreference[];
}

export interface NotificationPreferenceResponse {
    data: NotificationPreference;
}
