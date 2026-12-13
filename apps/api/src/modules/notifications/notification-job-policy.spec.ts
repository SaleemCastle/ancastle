import { describe, expect, it } from 'vitest';
import {
  NotificationCategory,
  NotificationEventType,
  NotificationSeverity,
} from '../../generated/prisma/client.js';
import { Permission } from '../authorization/permissions.js';
import {
  NOTIFICATION_JOB_MAX_ATTEMPTS,
  notificationEventPolicy,
  notificationRetryDelayMs,
  preferenceAllowsNotification,
} from './notification-job-policy.js';

describe('notification job policy', () => {
  it('maps every event family to its approved reader permission and category', () => {
    expect(
      notificationEventPolicy(NotificationEventType.ORDER_CONFIRMED),
    ).toEqual({
      category: NotificationCategory.ORDERS,
      permission: Permission.ORDER_READ,
    });
    expect(
      notificationEventPolicy(NotificationEventType.ORDER_DELIVERY_REMINDER),
    ).toEqual({
      category: NotificationCategory.ORDERS,
      permission: Permission.ORDER_READ,
    });
    expect(
      notificationEventPolicy(NotificationEventType.DELIVERY_DISPATCHED),
    ).toEqual({
      category: NotificationCategory.DELIVERY,
      permission: Permission.DELIVERY_DIRECTORY_READ,
    });
    expect(
      notificationEventPolicy(NotificationEventType.DELIVERY_OVERDUE_REMINDER),
    ).toEqual({
      category: NotificationCategory.DELIVERY,
      permission: Permission.DELIVERY_DIRECTORY_READ,
    });
    expect(
      notificationEventPolicy(NotificationEventType.INVOICE_ISSUED),
    ).toEqual({
      category: NotificationCategory.INVOICES,
      permission: Permission.INVOICE_READ,
    });
    for (const eventType of [
      NotificationEventType.INVOICE_DUE_REMINDER,
      NotificationEventType.INVOICE_OVERDUE_REMINDER,
    ]) {
      expect(notificationEventPolicy(eventType)).toEqual({
        category: NotificationCategory.INVOICES,
        permission: Permission.INVOICE_READ,
      });
    }
    expect(
      notificationEventPolicy(NotificationEventType.PAYMENT_REVERSED),
    ).toEqual({
      category: NotificationCategory.PAYMENTS,
      permission: Permission.PAYMENT_READ,
    });
    expect(
      notificationEventPolicy(NotificationEventType.EXPENSE_POSTED),
    ).toEqual({
      category: NotificationCategory.EXPENSES,
      permission: Permission.EXPENSE_READ,
    });
    expect(
      notificationEventPolicy(NotificationEventType.POULTRY_MORTALITY_RECORDED),
    ).toEqual({
      category: NotificationCategory.POULTRY,
      permission: Permission.FLOCK_READ,
    });
    for (const eventType of [
      NotificationEventType.FLOCK_MATURITY_DUE,
      NotificationEventType.FLOCK_MORTALITY_THRESHOLD,
      NotificationEventType.FLOCK_FEED_INACTIVITY,
    ]) {
      expect(notificationEventPolicy(eventType)).toEqual({
        category: NotificationCategory.POULTRY,
        permission: Permission.FLOCK_READ,
      });
    }
    expect(
      notificationEventPolicy(NotificationEventType.INVENTORY_LOW_STOCK),
    ).toEqual({
      category: NotificationCategory.INVENTORY,
      permission: Permission.INVENTORY_READ,
    });
  });

  it('keeps action-required notifications enabled when a category is muted', () => {
    expect(
      preferenceAllowsNotification(NotificationSeverity.ACTION_REQUIRED, false),
    ).toBe(true);
    expect(
      preferenceAllowsNotification(NotificationSeverity.INFORMATIONAL, false),
    ).toBe(false);
    expect(
      preferenceAllowsNotification(
        NotificationSeverity.INFORMATIONAL,
        undefined,
      ),
    ).toBe(true);
  });

  it('uses capped exponential retry delays and a finite attempt limit', () => {
    expect(notificationRetryDelayMs(1)).toBe(15_000);
    expect(notificationRetryDelayMs(2)).toBe(60_000);
    expect(notificationRetryDelayMs(8)).toBe(12 * 60 * 60_000);
    expect(NOTIFICATION_JOB_MAX_ATTEMPTS).toBe(8);
  });
});
