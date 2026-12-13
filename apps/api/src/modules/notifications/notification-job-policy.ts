import {
  NotificationCategory,
  NotificationEventType,
  NotificationSeverity,
} from '../../generated/prisma/client.js';
import { Permission } from '../authorization/permissions.js';

export interface NotificationEventPolicy {
  category: NotificationCategory;
  permission: (typeof Permission)[keyof typeof Permission];
}

export function notificationEventPolicy(
  eventType: NotificationEventType,
): NotificationEventPolicy {
  switch (eventType) {
    case NotificationEventType.ORDER_CONFIRMED:
    case NotificationEventType.ORDER_CANCELLED:
    case NotificationEventType.ORDER_DELIVERY_REMINDER:
      return {
        category: NotificationCategory.ORDERS,
        permission: Permission.ORDER_READ,
      };
    case NotificationEventType.DELIVERY_DISPATCHED:
    case NotificationEventType.DELIVERY_COMPLETED:
    case NotificationEventType.DELIVERY_PARTIAL:
    case NotificationEventType.DELIVERY_FAILED:
    case NotificationEventType.DELIVERY_CANCELLED:
    case NotificationEventType.DELIVERY_RESCHEDULED:
    case NotificationEventType.DELIVERY_OVERDUE_REMINDER:
      return {
        category: NotificationCategory.DELIVERY,
        permission: Permission.DELIVERY_DIRECTORY_READ,
      };
    case NotificationEventType.INVOICE_ISSUED:
    case NotificationEventType.INVOICE_DUE_REMINDER:
    case NotificationEventType.INVOICE_OVERDUE_REMINDER:
      return {
        category: NotificationCategory.INVOICES,
        permission: Permission.INVOICE_READ,
      };
    case NotificationEventType.PAYMENT_VERIFIED:
    case NotificationEventType.PAYMENT_REVERSED:
      return {
        category: NotificationCategory.PAYMENTS,
        permission: Permission.PAYMENT_READ,
      };
    case NotificationEventType.EXPENSE_POSTED:
    case NotificationEventType.EXPENSE_VOIDED:
    case NotificationEventType.EXPENSE_PAYMENT_RECORDED:
    case NotificationEventType.EXPENSE_PAYMENT_REVERSED:
      return {
        category: NotificationCategory.EXPENSES,
        permission: Permission.EXPENSE_READ,
      };
    case NotificationEventType.POULTRY_MORTALITY_RECORDED:
    case NotificationEventType.FLOCK_MATURITY_DUE:
    case NotificationEventType.FLOCK_MORTALITY_THRESHOLD:
    case NotificationEventType.FLOCK_FEED_INACTIVITY:
      return {
        category: NotificationCategory.POULTRY,
        permission: Permission.FLOCK_READ,
      };
    case NotificationEventType.INVENTORY_LOW_STOCK:
      return {
        category: NotificationCategory.INVENTORY,
        permission: Permission.INVENTORY_READ,
      };
  }
}

export function preferenceAllowsNotification(
  severity: NotificationSeverity,
  inAppEnabled: boolean | undefined,
): boolean {
  return (
    severity === NotificationSeverity.ACTION_REQUIRED || inAppEnabled !== false
  );
}

export const NOTIFICATION_JOB_MAX_ATTEMPTS = 8;

const RETRY_DELAYS_MS = [
  15_000,
  60_000,
  5 * 60_000,
  15 * 60_000,
  60 * 60_000,
  6 * 60 * 60_000,
  12 * 60 * 60_000,
] as const;

export function notificationRetryDelayMs(attemptCount: number): number {
  const index = Math.max(
    0,
    Math.min(attemptCount - 1, RETRY_DELAYS_MS.length - 1),
  );
  return RETRY_DELAYS_MS[index];
}
