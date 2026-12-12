-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM (
  'ORDERS',
  'DELIVERY',
  'INVOICES',
  'PAYMENTS',
  'EXPENSES',
  'POULTRY'
);

-- CreateEnum
CREATE TYPE "NotificationEventType" AS ENUM (
  'ORDER_CONFIRMED',
  'ORDER_CANCELLED',
  'DELIVERY_DISPATCHED',
  'DELIVERY_COMPLETED',
  'DELIVERY_PARTIAL',
  'DELIVERY_FAILED',
  'DELIVERY_CANCELLED',
  'DELIVERY_RESCHEDULED',
  'INVOICE_ISSUED',
  'PAYMENT_VERIFIED',
  'PAYMENT_REVERSED',
  'EXPENSE_POSTED',
  'EXPENSE_VOIDED',
  'EXPENSE_PAYMENT_RECORDED',
  'EXPENSE_PAYMENT_REVERSED',
  'POULTRY_MORTALITY_RECORDED'
);

-- CreateEnum
CREATE TYPE "NotificationSeverity" AS ENUM ('INFORMATIONAL', 'ACTION_REQUIRED');

-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP');

-- CreateEnum
CREATE TYPE "NotificationSourceType" AS ENUM (
  'ORDER_EVENT',
  'DELIVERY_EVENT',
  'INVOICE_LIFECYCLE_EVENT',
  'PAYMENT_LIFECYCLE_EVENT',
  'EXPENSE_LIFECYCLE_EVENT',
  'EXPENSE_PAYMENT_EVENT',
  'MORTALITY_EVENT'
);

-- CreateEnum
CREATE TYPE "NotificationJobStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'RETRY',
  'COMPLETED',
  'DEAD'
);

-- CreateTable
CREATE TABLE "notification_outbox_events" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "farmId" UUID,
  "eventType" "NotificationEventType" NOT NULL,
  "severity" "NotificationSeverity" NOT NULL,
  "sourceType" "NotificationSourceType" NOT NULL,
  "sourceId" UUID NOT NULL,
  "deduplicationKey" VARCHAR(200) NOT NULL,
  "occurredAt" TIMESTAMPTZ(3) NOT NULL,
  "status" "NotificationJobStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedUntil" TIMESTAMPTZ(3),
  "claimToken" UUID,
  "processedAt" TIMESTAMPTZ(3),
  "lastFailureCode" VARCHAR(80),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "notification_outbox_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notification_outbox_events_attempt_count_check" CHECK ("attemptCount" >= 0),
  CONSTRAINT "notification_outbox_events_source_type_check" CHECK (
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED') AND "sourceType" = 'ORDER_EVENT')
    OR
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED') AND "sourceType" = 'DELIVERY_EVENT')
    OR
    ("eventType" = 'INVOICE_ISSUED' AND "sourceType" = 'INVOICE_LIFECYCLE_EVENT')
    OR
    ("eventType" IN ('PAYMENT_VERIFIED', 'PAYMENT_REVERSED') AND "sourceType" = 'PAYMENT_LIFECYCLE_EVENT')
    OR
    ("eventType" IN ('EXPENSE_POSTED', 'EXPENSE_VOIDED') AND "sourceType" = 'EXPENSE_LIFECYCLE_EVENT')
    OR
    ("eventType" IN ('EXPENSE_PAYMENT_RECORDED', 'EXPENSE_PAYMENT_REVERSED') AND "sourceType" = 'EXPENSE_PAYMENT_EVENT')
    OR
    ("eventType" = 'POULTRY_MORTALITY_RECORDED' AND "sourceType" = 'MORTALITY_EVENT')
  ),
  CONSTRAINT "notification_outbox_events_severity_check" CHECK (
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'PAYMENT_REVERSED', 'EXPENSE_VOIDED', 'EXPENSE_PAYMENT_REVERSED') AND "severity" = 'ACTION_REQUIRED')
    OR
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED', 'INVOICE_ISSUED', 'PAYMENT_VERIFIED', 'EXPENSE_POSTED', 'EXPENSE_PAYMENT_RECORDED', 'POULTRY_MORTALITY_RECORDED') AND "severity" = 'INFORMATIONAL')
  ),
  CONSTRAINT "notification_outbox_events_scope_check" CHECK (
    ("eventType" IN ('DELIVERY_DISPATCHED', 'DELIVERY_COMPLETED', 'DELIVERY_PARTIAL', 'DELIVERY_FAILED', 'DELIVERY_CANCELLED', 'DELIVERY_RESCHEDULED', 'POULTRY_MORTALITY_RECORDED') AND "farmId" IS NOT NULL)
    OR
    ("eventType" IN ('ORDER_CONFIRMED', 'ORDER_CANCELLED', 'INVOICE_ISSUED', 'PAYMENT_VERIFIED', 'PAYMENT_REVERSED') AND "farmId" IS NULL)
    OR
    "eventType" IN ('EXPENSE_POSTED', 'EXPENSE_VOIDED', 'EXPENSE_PAYMENT_RECORDED', 'EXPENSE_PAYMENT_REVERSED')
  ),
  CONSTRAINT "notification_outbox_events_claim_check" CHECK (
    ("status" = 'PROCESSING' AND "lockedUntil" IS NOT NULL AND "claimToken" IS NOT NULL)
    OR
    ("status" <> 'PROCESSING' AND "lockedUntil" IS NULL AND "claimToken" IS NULL)
  ),
  CONSTRAINT "notification_outbox_events_completed_check" CHECK (
    "status" <> 'COMPLETED' OR "processedAt" IS NOT NULL
  )
);

-- CreateTable
CREATE TABLE "notifications" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "recipientMembershipId" UUID NOT NULL,
  "outboxEventId" UUID NOT NULL,
  "channel" "NotificationChannel" NOT NULL DEFAULT 'IN_APP',
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "readAt" TIMESTAMPTZ(3),
  "archivedAt" TIMESTAMPTZ(3),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_expiry_check" CHECK ("expiresAt" > "createdAt")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "membershipId" UUID NOT NULL,
  "category" "NotificationCategory" NOT NULL,
  "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "notification_outbox_events_organizationId_id_key"
  ON "notification_outbox_events"("organizationId", "id");
CREATE UNIQUE INDEX "notification_outbox_events_organizationId_deduplicationKey_key"
  ON "notification_outbox_events"("organizationId", "deduplicationKey");
CREATE UNIQUE INDEX "notification_outbox_events_organizationId_sourceType_sourceId_key"
  ON "notification_outbox_events"("organizationId", "sourceType", "sourceId");
CREATE INDEX "notification_outbox_events_status_availableAt_createdAt_idx"
  ON "notification_outbox_events"("status", "availableAt", "createdAt");
CREATE INDEX "notification_outbox_events_organizationId_status_availableAt_createdAt_idx"
  ON "notification_outbox_events"("organizationId", "status", "availableAt", "createdAt");
CREATE INDEX "notification_outbox_events_organizationId_farmId_createdAt_id_idx"
  ON "notification_outbox_events"("organizationId", "farmId", "createdAt", "id");

CREATE UNIQUE INDEX "notifications_organizationId_recipientMembershipId_outboxEventId_channel_key"
  ON "notifications"("organizationId", "recipientMembershipId", "outboxEventId", "channel");
CREATE INDEX "notifications_organizationId_recipientMembershipId_createdAt_id_idx"
  ON "notifications"("organizationId", "recipientMembershipId", "createdAt", "id");
CREATE INDEX "notifications_organizationId_recipientMembershipId_readAt_createdAt_idx"
  ON "notifications"("organizationId", "recipientMembershipId", "readAt", "createdAt");
CREATE INDEX "notifications_organizationId_recipientMembershipId_archivedAt_createdAt_idx"
  ON "notifications"("organizationId", "recipientMembershipId", "archivedAt", "createdAt");
CREATE INDEX "notifications_expiresAt_idx" ON "notifications"("expiresAt");

CREATE UNIQUE INDEX "notification_preferences_organizationId_membershipId_category_key"
  ON "notification_preferences"("organizationId", "membershipId", "category");
CREATE INDEX "notification_preferences_organizationId_category_membershipId_idx"
  ON "notification_preferences"("organizationId", "category", "membershipId");

-- AddForeignKey
ALTER TABLE "notification_outbox_events"
  ADD CONSTRAINT "notification_outbox_events_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "notification_outbox_events"
  ADD CONSTRAINT "notification_outbox_events_organizationId_farmId_fkey"
  FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_organizationId_recipientMembershipId_fkey"
  FOREIGN KEY ("organizationId", "recipientMembershipId")
  REFERENCES "organization_memberships"("organizationId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_organizationId_outboxEventId_fkey"
  FOREIGN KEY ("organizationId", "outboxEventId")
  REFERENCES "notification_outbox_events"("organizationId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "notification_preferences"
  ADD CONSTRAINT "notification_preferences_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "notification_preferences"
  ADD CONSTRAINT "notification_preferences_organizationId_membershipId_fkey"
  FOREIGN KEY ("organizationId", "membershipId")
  REFERENCES "organization_memberships"("organizationId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
