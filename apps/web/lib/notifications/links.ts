import type { Notification, NotificationEventType } from '@ancastle/types';
import { applicationHref } from '../application/selection';

export function notificationEventLabel(eventType: NotificationEventType): string {
    return eventType
        .split('_')
        .map((part) => part.charAt(0) + part.slice(1).toLowerCase())
        .join(' ');
}

export function notificationSourceHref(notification: Notification, organizationId: string) {
    const id = notification.source.id;
    switch (notification.eventType) {
        case 'ORDER_CONFIRMED':
        case 'ORDER_CANCELLED':
        case 'ORDER_DELIVERY_REMINDER':
            return applicationHref(`/app/orders/${id}`, organizationId);
        case 'DELIVERY_OVERDUE_REMINDER':
            return applicationHref(
                `/app/delivery-runs/${id}`,
                organizationId,
                notification.farmId ?? undefined,
            );
        case 'DELIVERY_DISPATCHED':
        case 'DELIVERY_COMPLETED':
        case 'DELIVERY_PARTIAL':
        case 'DELIVERY_FAILED':
        case 'DELIVERY_CANCELLED':
        case 'DELIVERY_RESCHEDULED':
            return applicationHref(
                '/app/delivery-runs',
                organizationId,
                notification.farmId ?? undefined,
            );
        case 'INVOICE_ISSUED':
        case 'INVOICE_DUE_REMINDER':
        case 'INVOICE_OVERDUE_REMINDER':
            return applicationHref(`/app/invoices/${id}`, organizationId);
        case 'PAYMENT_VERIFIED':
        case 'PAYMENT_REVERSED':
            return applicationHref(`/app/payments/${id}`, organizationId);
        case 'EXPENSE_POSTED':
        case 'EXPENSE_VOIDED':
            return applicationHref(`/app/expenses/${id}`, organizationId);
        case 'EXPENSE_PAYMENT_RECORDED':
        case 'EXPENSE_PAYMENT_REVERSED':
            return applicationHref('/app/expenses', organizationId);
        case 'POULTRY_MORTALITY_RECORDED':
        case 'FLOCK_MATURITY_DUE':
        case 'FLOCK_MORTALITY_THRESHOLD':
        case 'FLOCK_FEED_INACTIVITY':
            return applicationHref('/app/flocks', organizationId, notification.farmId ?? undefined);
        case 'INVENTORY_LOW_STOCK':
            return notification.farmId
                ? applicationHref('/app/inventory/stock', organizationId, notification.farmId)
                : applicationHref('/app/inventory', organizationId);
        default:
            return applicationHref('/app/notifications', organizationId);
    }
}

