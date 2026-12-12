ALTER TABLE "flocks"
  ADD COLUMN "mortalityAlertThresholdPercent" DECIMAL(5,2),
  ADD COLUMN "feedInactivityReminderDays" INTEGER;

ALTER TABLE "flocks"
  ADD CONSTRAINT "flocks_mortality_alert_threshold_range_check"
    CHECK ("mortalityAlertThresholdPercent" IS NULL OR ("mortalityAlertThresholdPercent" > 0 AND "mortalityAlertThresholdPercent" <= 100)),
  ADD CONSTRAINT "flocks_feed_inactivity_reminder_days_range_check"
    CHECK ("feedInactivityReminderDays" IS NULL OR ("feedInactivityReminderDays" BETWEEN 1 AND 365));

ALTER TABLE "notification_outbox_events"
  DROP CONSTRAINT "notification_outbox_events_source_type_check",
  DROP CONSTRAINT "notification_outbox_events_severity_check",
  DROP CONSTRAINT "notification_outbox_events_scope_check";

ALTER TABLE "notification_outbox_events"
  ADD CONSTRAINT "notification_outbox_events_source_type_check" CHECK (
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED') AND "sourceType" = 'ORDER_EVENT') OR
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED') AND "sourceType" = 'DELIVERY_EVENT') OR
    ("eventType" = 'INVOICE_ISSUED' AND "sourceType" = 'INVOICE_LIFECYCLE_EVENT') OR
    ("eventType" IN ('PAYMENT_VERIFIED', 'PAYMENT_REVERSED') AND "sourceType" = 'PAYMENT_LIFECYCLE_EVENT') OR
    ("eventType" IN ('EXPENSE_POSTED', 'EXPENSE_VOIDED') AND "sourceType" = 'EXPENSE_LIFECYCLE_EVENT') OR
    ("eventType" IN ('EXPENSE_PAYMENT_RECORDED', 'EXPENSE_PAYMENT_REVERSED') AND "sourceType" = 'EXPENSE_PAYMENT_EVENT') OR
    ("eventType" = 'POULTRY_MORTALITY_RECORDED' AND "sourceType" = 'MORTALITY_EVENT') OR
    ("eventType" = 'INVENTORY_LOW_STOCK' AND "sourceType" = 'INVENTORY_MOVEMENT') OR
    ("eventType" IN ('FLOCK_MATURITY_DUE', 'FLOCK_MORTALITY_THRESHOLD', 'FLOCK_FEED_INACTIVITY') AND "sourceType" = 'FLOCK_REMINDER')
  ),
  ADD CONSTRAINT "notification_outbox_events_severity_check" CHECK (
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'PAYMENT_REVERSED', 'EXPENSE_VOIDED', 'EXPENSE_PAYMENT_REVERSED', 'INVENTORY_LOW_STOCK') AND "severity" = 'ACTION_REQUIRED') OR
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED', 'INVOICE_ISSUED', 'PAYMENT_VERIFIED', 'EXPENSE_POSTED', 'EXPENSE_PAYMENT_RECORDED', 'POULTRY_MORTALITY_RECORDED', 'FLOCK_MATURITY_DUE', 'FLOCK_MORTALITY_THRESHOLD', 'FLOCK_FEED_INACTIVITY') AND "severity" = 'INFORMATIONAL')
  ),
  ADD CONSTRAINT "notification_outbox_events_scope_check" CHECK (
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED', 'POULTRY_MORTALITY_RECORDED', 'INVENTORY_LOW_STOCK', 'FLOCK_MATURITY_DUE', 'FLOCK_MORTALITY_THRESHOLD', 'FLOCK_FEED_INACTIVITY') AND "farmId" IS NOT NULL) OR
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED', 'INVOICE_ISSUED', 'PAYMENT_VERIFIED', 'PAYMENT_REVERSED') AND "farmId" IS NULL) OR
    "eventType" IN ('EXPENSE_POSTED', 'EXPENSE_VOIDED', 'EXPENSE_PAYMENT_RECORDED', 'EXPENSE_PAYMENT_REVERSED')
  );
