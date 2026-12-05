-- CreateEnum
CREATE TYPE "ExpenseAttribution" AS ENUM ('FARM', 'SHARED_UNALLOCATED');

-- CreateEnum
CREATE TYPE "ExpenseStatus" AS ENUM ('DRAFT', 'POSTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "ExpenseLifecycleEventType" AS ENUM ('POSTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "ExpensePaymentEventType" AS ENUM ('RECORDED', 'REVERSED');

-- CreateEnum
CREATE TYPE "ExpenseCommandOperation" AS ENUM ('CREATE_CATEGORY', 'UPDATE_CATEGORY', 'ARCHIVE_CATEGORY', 'CREATE_EXPENSE', 'UPDATE_DRAFT_EXPENSE', 'POST_EXPENSE', 'VOID_EXPENSE', 'RECORD_EXPENSE_PAYMENT', 'REVERSE_EXPENSE_PAYMENT');

-- CreateTable
CREATE TABLE "expense_categories" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID,
    "categoryId" UUID NOT NULL,
    "supplierId" UUID,
    "recordedByMembershipId" UUID NOT NULL,
    "attribution" "ExpenseAttribution" NOT NULL,
    "status" "ExpenseStatus" NOT NULL DEFAULT 'DRAFT',
    "occurredOn" DATE NOT NULL,
    "amount" DECIMAL(34,2) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "reference" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_lifecycle_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "actorMembershipId" UUID NOT NULL,
    "type" "ExpenseLifecycleEventType" NOT NULL,
    "reason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_lifecycle_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_payment_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "actorMembershipId" UUID NOT NULL,
    "type" "ExpensePaymentEventType" NOT NULL,
    "amount" DECIMAL(34,2),
    "paymentDate" DATE,
    "method" VARCHAR(80),
    "evidenceReference" VARCHAR(200),
    "reversesEventId" UUID,
    "reason" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expense_source_references" (
    "organizationId" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "sourceFarmId" UUID NOT NULL,
    "inventoryItemId" UUID NOT NULL,
    "inventoryMovementId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_source_references_pkey" PRIMARY KEY ("organizationId","expenseId","inventoryMovementId")
);

-- CreateTable
CREATE TABLE "expense_command_receipts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "key" UUID NOT NULL,
    "operation" "ExpenseCommandOperation" NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "expenseId" UUID,
    "expenseCategoryId" UUID,
    "actorMembershipId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expense_command_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "expense_categories_organizationId_isActive_name_idx" ON "expense_categories"("organizationId", "isActive", "name");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_organizationId_id_key" ON "expense_categories"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_categories_organizationId_name_key" ON "expense_categories"("organizationId", "name");

-- CreateIndex
CREATE INDEX "expenses_organizationId_status_occurredOn_id_idx" ON "expenses"("organizationId", "status", "occurredOn", "id");

-- CreateIndex
CREATE INDEX "expenses_organizationId_categoryId_occurredOn_id_idx" ON "expenses"("organizationId", "categoryId", "occurredOn", "id");

-- CreateIndex
CREATE INDEX "expenses_organizationId_farmId_occurredOn_id_idx" ON "expenses"("organizationId", "farmId", "occurredOn", "id");

-- CreateIndex
CREATE INDEX "expenses_organizationId_attribution_occurredOn_id_idx" ON "expenses"("organizationId", "attribution", "occurredOn", "id");

-- CreateIndex
CREATE INDEX "expenses_organizationId_supplierId_occurredOn_id_idx" ON "expenses"("organizationId", "supplierId", "occurredOn", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expenses_organizationId_id_key" ON "expenses"("organizationId", "id");

-- CreateIndex
CREATE INDEX "expense_lifecycle_events_organizationId_expenseId_createdAt_idx" ON "expense_lifecycle_events"("organizationId", "expenseId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_lifecycle_events_organizationId_expenseId_id_key" ON "expense_lifecycle_events"("organizationId", "expenseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_lifecycle_events_organizationId_expenseId_type_key" ON "expense_lifecycle_events"("organizationId", "expenseId", "type");

-- CreateIndex
CREATE INDEX "expense_payment_events_organizationId_expenseId_paymentDate_idx" ON "expense_payment_events"("organizationId", "expenseId", "paymentDate", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_payment_events_organizationId_expenseId_id_key" ON "expense_payment_events"("organizationId", "expenseId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "expense_payment_events_organizationId_expenseId_reversesEve_key" ON "expense_payment_events"("organizationId", "expenseId", "reversesEventId");

-- CreateIndex
CREATE INDEX "expense_source_references_organizationId_expenseId_idx" ON "expense_source_references"("organizationId", "expenseId");

-- CreateIndex
CREATE UNIQUE INDEX "expense_source_references_organizationId_inventoryMovementI_key" ON "expense_source_references"("organizationId", "inventoryMovementId");

-- CreateIndex
CREATE INDEX "expense_command_receipts_organizationId_expenseId_createdAt_idx" ON "expense_command_receipts"("organizationId", "expenseId", "createdAt");

-- CreateIndex
CREATE INDEX "expense_command_receipts_organizationId_expenseCategoryId_c_idx" ON "expense_command_receipts"("organizationId", "expenseCategoryId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "expense_command_receipts_organizationId_key_key" ON "expense_command_receipts"("organizationId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_organizationId_id_key" ON "suppliers"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "expense_categories" ADD CONSTRAINT "expense_categories_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_categoryId_fkey" FOREIGN KEY ("organizationId", "categoryId") REFERENCES "expense_categories"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_supplierId_fkey" FOREIGN KEY ("organizationId", "supplierId") REFERENCES "suppliers"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_organizationId_recordedByMembershipId_fkey" FOREIGN KEY ("organizationId", "recordedByMembershipId") REFERENCES "organization_memberships"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_lifecycle_events" ADD CONSTRAINT "expense_lifecycle_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_lifecycle_events" ADD CONSTRAINT "expense_lifecycle_events_organizationId_expenseId_fkey" FOREIGN KEY ("organizationId", "expenseId") REFERENCES "expenses"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_lifecycle_events" ADD CONSTRAINT "expense_lifecycle_events_organizationId_actorMembershipId_fkey" FOREIGN KEY ("organizationId", "actorMembershipId") REFERENCES "organization_memberships"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_payment_events" ADD CONSTRAINT "expense_payment_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_payment_events" ADD CONSTRAINT "expense_payment_events_organizationId_expenseId_fkey" FOREIGN KEY ("organizationId", "expenseId") REFERENCES "expenses"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_payment_events" ADD CONSTRAINT "expense_payment_events_organizationId_actorMembershipId_fkey" FOREIGN KEY ("organizationId", "actorMembershipId") REFERENCES "organization_memberships"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_payment_events" ADD CONSTRAINT "expense_payment_events_organizationId_expenseId_reversesEv_fkey" FOREIGN KEY ("organizationId", "expenseId", "reversesEventId") REFERENCES "expense_payment_events"("organizationId", "expenseId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_source_references" ADD CONSTRAINT "expense_source_references_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_source_references" ADD CONSTRAINT "expense_source_references_organizationId_expenseId_fkey" FOREIGN KEY ("organizationId", "expenseId") REFERENCES "expenses"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_source_references" ADD CONSTRAINT "expense_source_references_organizationId_sourceFarmId_inve_fkey" FOREIGN KEY ("organizationId", "sourceFarmId", "inventoryItemId", "inventoryMovementId") REFERENCES "inventory_movements"("organizationId", "farmId", "inventoryItemId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_command_receipts" ADD CONSTRAINT "expense_command_receipts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_command_receipts" ADD CONSTRAINT "expense_command_receipts_organizationId_expenseId_fkey" FOREIGN KEY ("organizationId", "expenseId") REFERENCES "expenses"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_command_receipts" ADD CONSTRAINT "expense_command_receipts_organizationId_expenseCategoryId_fkey" FOREIGN KEY ("organizationId", "expenseCategoryId") REFERENCES "expense_categories"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "expense_command_receipts" ADD CONSTRAINT "expense_command_receipts_organizationId_actorMembershipId_fkey" FOREIGN KEY ("organizationId", "actorMembershipId") REFERENCES "organization_memberships"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Exact JMD values use PostgreSQL numeric(34,2); these checks protect writes
-- that bypass application validation.
ALTER TABLE "expense_categories" ADD CONSTRAINT expense_categories_name_nonblank CHECK (length(btrim(name)) > 0);
ALTER TABLE "expenses" ADD CONSTRAINT expenses_amount_positive CHECK (amount > 0 AND amount::text <> 'NaN');
ALTER TABLE "expenses" ADD CONSTRAINT expenses_description_nonblank CHECK (length(btrim(description)) > 0);
ALTER TABLE "expenses" ADD CONSTRAINT expenses_attribution_scope CHECK (
  (attribution = 'FARM' AND "farmId" IS NOT NULL) OR
  (attribution = 'SHARED_UNALLOCATED' AND "farmId" IS NULL)
);
ALTER TABLE "expense_lifecycle_events" ADD CONSTRAINT expense_lifecycle_event_reason CHECK (
  (type = 'POSTED' AND reason IS NULL) OR
  (type = 'VOIDED' AND reason IS NOT NULL AND length(btrim(reason)) > 0)
);
ALTER TABLE "expense_payment_events" ADD CONSTRAINT expense_payment_event_shape CHECK (
  (type = 'RECORDED' AND amount > 0 AND amount::text <> 'NaN' AND "paymentDate" IS NOT NULL AND method IS NOT NULL
    AND length(btrim(method)) > 0 AND "reversesEventId" IS NULL AND reason IS NULL) OR
  (type = 'REVERSED' AND amount IS NULL AND "paymentDate" IS NULL AND method IS NULL
    AND "evidenceReference" IS NULL AND "reversesEventId" IS NOT NULL
    AND reason IS NOT NULL AND length(btrim(reason)) > 0)
);
ALTER TABLE "expense_command_receipts" ADD CONSTRAINT expense_command_receipt_shape CHECK (
  "requestHash" ~ '^[0-9a-f]{64}$' AND
  (("expenseId" IS NOT NULL AND "expenseCategoryId" IS NULL
      AND operation IN ('CREATE_EXPENSE','UPDATE_DRAFT_EXPENSE','POST_EXPENSE','VOID_EXPENSE','RECORD_EXPENSE_PAYMENT','REVERSE_EXPENSE_PAYMENT')) OR
   ("expenseId" IS NULL AND "expenseCategoryId" IS NOT NULL
      AND operation IN ('CREATE_CATEGORY','UPDATE_CATEGORY','ARCHIVE_CATEGORY')))
);

CREATE FUNCTION reject_expense_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;

CREATE FUNCTION guard_expense_category_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'expense categories cannot be deleted; archive them instead' USING ERRCODE = '55000'; END IF;
  IF ROW(NEW.id, NEW."organizationId", NEW."createdAt") IS DISTINCT FROM ROW(OLD.id, OLD."organizationId", OLD."createdAt") THEN
    RAISE EXCEPTION 'expense category identity is immutable' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION guard_expense_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'expenses cannot be deleted or truncated' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'expenses must start as draft' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id, NEW."organizationId", NEW."recordedByMembershipId", NEW."createdAt")
    IS DISTINCT FROM ROW(OLD.id, OLD."organizationId", OLD."recordedByMembershipId", OLD."createdAt") THEN
    RAISE EXCEPTION 'expense identity and recorder are immutable' USING ERRCODE = '55000';
  END IF;
  IF OLD.status = 'DRAFT' AND NEW.status IN ('DRAFT','POSTED') THEN
    IF NEW.status = 'POSTED' AND ROW(NEW."organizationId", NEW."farmId", NEW."categoryId", NEW."supplierId", NEW."recordedByMembershipId", NEW.attribution, NEW."occurredOn", NEW.amount, NEW.description, NEW.reference)
      IS DISTINCT FROM ROW(OLD."organizationId", OLD."farmId", OLD."categoryId", OLD."supplierId", OLD."recordedByMembershipId", OLD.attribution, OLD."occurredOn", OLD.amount, OLD.description, OLD.reference) THEN
      RAISE EXCEPTION 'posting cannot change expense details' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'POSTED' AND NEW.status = 'VOIDED' AND ROW(NEW."organizationId", NEW."farmId", NEW."categoryId", NEW."supplierId", NEW."recordedByMembershipId", NEW.attribution, NEW."occurredOn", NEW.amount, NEW.description, NEW.reference)
    IS NOT DISTINCT FROM ROW(OLD."organizationId", OLD."farmId", OLD."categoryId", OLD."supplierId", OLD."recordedByMembershipId", OLD.attribution, OLD."occurredOn", OLD.amount, OLD.description, OLD.reference) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'posted or voided expense history is immutable' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER expenses_guard BEFORE INSERT OR UPDATE OR DELETE ON "expenses" FOR EACH ROW EXECUTE FUNCTION guard_expense_row();
CREATE TRIGGER expenses_no_truncate BEFORE TRUNCATE ON "expenses" FOR EACH STATEMENT EXECUTE FUNCTION reject_expense_history_mutation();
CREATE TRIGGER expense_categories_guard BEFORE UPDATE OR DELETE ON "expense_categories" FOR EACH ROW EXECUTE FUNCTION guard_expense_category_update();
CREATE TRIGGER expense_categories_no_truncate BEFORE TRUNCATE ON "expense_categories" FOR EACH STATEMENT EXECUTE FUNCTION reject_expense_history_mutation();

CREATE FUNCTION validate_expense_lifecycle_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_status "ExpenseStatus";
BEGIN
  SELECT status INTO current_status FROM "expenses" WHERE "organizationId" = NEW."organizationId" AND id = NEW."expenseId";
  IF (NEW.type = 'POSTED' AND current_status <> 'POSTED') OR (NEW.type = 'VOIDED' AND current_status <> 'VOIDED') THEN
    RAISE EXCEPTION 'lifecycle event does not match expense state' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER expense_lifecycle_event_validate BEFORE INSERT ON "expense_lifecycle_events" FOR EACH ROW EXECUTE FUNCTION validate_expense_lifecycle_event();
CREATE TRIGGER expense_lifecycle_events_immutable BEFORE UPDATE OR DELETE ON "expense_lifecycle_events" FOR EACH ROW EXECUTE FUNCTION reject_expense_history_mutation();
CREATE TRIGGER expense_lifecycle_events_no_truncate BEFORE TRUNCATE ON "expense_lifecycle_events" FOR EACH STATEMENT EXECUTE FUNCTION reject_expense_history_mutation();

CREATE FUNCTION assert_expense_lifecycle_consistency() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expense_org UUID; expense_id UUID; current_status "ExpenseStatus"; posted_count INTEGER; voided_count INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'expenses' THEN
    expense_org := COALESCE(NEW."organizationId", OLD."organizationId");
    expense_id := COALESCE(NEW.id, OLD.id);
  ELSE
    expense_org := COALESCE(NEW."organizationId", OLD."organizationId");
    expense_id := COALESCE(NEW."expenseId", OLD."expenseId");
  END IF;
  SELECT status INTO current_status FROM "expenses" WHERE "organizationId" = expense_org AND id = expense_id;
  SELECT count(*) FILTER (WHERE type = 'POSTED'), count(*) FILTER (WHERE type = 'VOIDED')
    INTO posted_count, voided_count FROM "expense_lifecycle_events" WHERE "organizationId" = expense_org AND "expenseId" = expense_id;
  IF (current_status = 'DRAFT' AND (posted_count <> 0 OR voided_count <> 0)) OR
     (current_status = 'POSTED' AND (posted_count <> 1 OR voided_count <> 0)) OR
     (current_status = 'VOIDED' AND (posted_count <> 1 OR voided_count <> 1)) THEN
    RAISE EXCEPTION 'expense lifecycle history is inconsistent' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER expense_lifecycle_consistency_on_expense AFTER INSERT OR UPDATE ON "expenses" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_expense_lifecycle_consistency();
CREATE CONSTRAINT TRIGGER expense_lifecycle_consistency_on_event AFTER INSERT ON "expense_lifecycle_events" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_expense_lifecycle_consistency();

CREATE FUNCTION guard_expense_source_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expense_row "expenses"%ROWTYPE; movement_reason "InventoryMovementReason";
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'expense source references are append-only' USING ERRCODE = '55000'; END IF;
  SELECT * INTO expense_row FROM "expenses" WHERE "organizationId" = NEW."organizationId" AND id = NEW."expenseId";
  SELECT reason INTO movement_reason FROM "inventory_movements" WHERE "organizationId" = NEW."organizationId" AND id = NEW."inventoryMovementId";
  IF expense_row.status <> 'DRAFT' OR expense_row.attribution <> 'FARM' OR expense_row."farmId" <> NEW."sourceFarmId" OR movement_reason <> 'RECEIPT' THEN
    RAISE EXCEPTION 'only a farm receipt can be linked to a draft farm expense' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER expense_source_reference_guard BEFORE INSERT OR UPDATE OR DELETE ON "expense_source_references" FOR EACH ROW EXECUTE FUNCTION guard_expense_source_reference();
CREATE TRIGGER expense_source_references_no_truncate BEFORE TRUNCATE ON "expense_source_references" FOR EACH STATEMENT EXECUTE FUNCTION reject_expense_history_mutation();

CREATE FUNCTION guard_expense_payment_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expense_status "ExpenseStatus"; expense_amount NUMERIC(34,2); paid_amount NUMERIC(34,2); reverse_type "ExpensePaymentEventType";
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'expense payment events are append-only' USING ERRCODE = '55000'; END IF;
  -- Serialize event insertion for this tenant before checking the derived balance.
  UPDATE "organizations" SET "isActive" = "isActive" WHERE id = NEW."organizationId";
  SELECT status, amount INTO expense_status, expense_amount FROM "expenses"
    WHERE "organizationId" = NEW."organizationId" AND id = NEW."expenseId" FOR UPDATE;
  IF expense_status <> 'POSTED' THEN RAISE EXCEPTION 'payments require a posted expense' USING ERRCODE = '23514'; END IF;
  IF NEW.type = 'RECORDED' THEN
    SELECT COALESCE(sum(p.amount), 0) INTO paid_amount FROM "expense_payment_events" p
      WHERE p."organizationId" = NEW."organizationId" AND p."expenseId" = NEW."expenseId" AND p.type = 'RECORDED'
      AND NOT EXISTS (SELECT 1 FROM "expense_payment_events" r WHERE r."organizationId" = p."organizationId" AND r."expenseId" = p."expenseId" AND r.type = 'REVERSED' AND r."reversesEventId" = p.id);
    IF paid_amount + NEW.amount > expense_amount THEN RAISE EXCEPTION 'payment exceeds expense balance' USING ERRCODE = '23514'; END IF;
  ELSE
    SELECT type INTO reverse_type FROM "expense_payment_events" WHERE "organizationId" = NEW."organizationId" AND "expenseId" = NEW."expenseId" AND id = NEW."reversesEventId";
    IF reverse_type IS DISTINCT FROM 'RECORDED' THEN RAISE EXCEPTION 'only recorded payments may be reversed' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER expense_payment_event_guard BEFORE INSERT OR UPDATE OR DELETE ON "expense_payment_events" FOR EACH ROW EXECUTE FUNCTION guard_expense_payment_event();
CREATE TRIGGER expense_payment_events_no_truncate BEFORE TRUNCATE ON "expense_payment_events" FOR EACH STATEMENT EXECUTE FUNCTION reject_expense_history_mutation();

CREATE TRIGGER expense_command_receipts_immutable BEFORE UPDATE OR DELETE ON "expense_command_receipts" FOR EACH ROW EXECUTE FUNCTION reject_expense_history_mutation();
CREATE TRIGGER expense_command_receipts_no_truncate BEFORE TRUNCATE ON "expense_command_receipts" FOR EACH STATEMENT EXECUTE FUNCTION reject_expense_history_mutation();
