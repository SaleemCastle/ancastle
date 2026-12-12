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
    ("eventType" = 'INVENTORY_LOW_STOCK' AND "sourceType" = 'INVENTORY_MOVEMENT')
  ),
  ADD CONSTRAINT "notification_outbox_events_severity_check" CHECK (
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'PAYMENT_REVERSED', 'EXPENSE_VOIDED', 'EXPENSE_PAYMENT_REVERSED', 'INVENTORY_LOW_STOCK') AND "severity" = 'ACTION_REQUIRED') OR
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED', 'INVOICE_ISSUED', 'PAYMENT_VERIFIED', 'EXPENSE_POSTED', 'EXPENSE_PAYMENT_RECORDED', 'POULTRY_MORTALITY_RECORDED') AND "severity" = 'INFORMATIONAL')
  ),
  ADD CONSTRAINT "notification_outbox_events_scope_check" CHECK (
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED', 'POULTRY_MORTALITY_RECORDED', 'INVENTORY_LOW_STOCK') AND "farmId" IS NOT NULL) OR
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED', 'INVOICE_ISSUED', 'PAYMENT_VERIFIED', 'PAYMENT_REVERSED') AND "farmId" IS NULL) OR
    "eventType" IN ('EXPENSE_POSTED', 'EXPENSE_VOIDED', 'EXPENSE_PAYMENT_RECORDED', 'EXPENSE_PAYMENT_REVERSED')
  );

CREATE TABLE "inventory_alert_states" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "farmId" UUID NOT NULL,
  "inventoryItemId" UUID NOT NULL,
  "isLow" BOOLEAN NOT NULL DEFAULT false,
  "lastMovementId" UUID,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "inventory_alert_states_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_alert_states_organizationId_farmId_inventoryItemId_key"
  ON "inventory_alert_states"("organizationId", "farmId", "inventoryItemId");
CREATE INDEX "inventory_alert_states_organizationId_isLow_updatedAt_idx"
  ON "inventory_alert_states"("organizationId", "isLow", "updatedAt");
ALTER TABLE "inventory_alert_states"
  ADD CONSTRAINT "inventory_alert_states_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_alert_states_organizationId_farmId_fkey"
    FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "inventory_alert_states_organizationId_inventoryItemId_fkey"
    FOREIGN KEY ("organizationId", "inventoryItemId") REFERENCES "inventory_items"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
