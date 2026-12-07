ALTER TYPE "ExpenseCommandOperation" ADD VALUE 'LINK_FEED_USAGE_PROVENANCE';

ALTER TABLE "expense_command_receipts"
  DROP CONSTRAINT expense_command_receipt_shape;
ALTER TABLE "expense_command_receipts"
  ADD CONSTRAINT expense_command_receipt_shape CHECK (
    "requestHash" ~ '^[0-9a-f]{64}$' AND
    (("expenseId" IS NOT NULL AND "expenseCategoryId" IS NULL
        AND operation IN ('CREATE_EXPENSE','UPDATE_DRAFT_EXPENSE','POST_EXPENSE','VOID_EXPENSE','RECORD_EXPENSE_PAYMENT','REVERSE_EXPENSE_PAYMENT','LINK_FEED_USAGE_PROVENANCE')) OR
     ("expenseId" IS NULL AND "expenseCategoryId" IS NOT NULL
        AND operation IN ('CREATE_CATEGORY','UPDATE_CATEGORY','ARCHIVE_CATEGORY')))
  );

CREATE UNIQUE INDEX "expense_source_references_provenance_scope_key"
  ON "expense_source_references"("organizationId", "expenseId", "sourceFarmId", "inventoryItemId", "inventoryMovementId");

CREATE TABLE "expense_feed_usage_provenance" (
  "organizationId" UUID NOT NULL,
  "expenseId" UUID NOT NULL,
  "farmId" UUID NOT NULL,
  "flockId" UUID NOT NULL,
  "inventoryItemId" UUID NOT NULL,
  "inventoryMovementId" UUID NOT NULL,
  "feedUsageId" UUID NOT NULL,
  "actorMembershipId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expense_feed_usage_provenance_pkey"
    PRIMARY KEY ("organizationId", "expenseId", "inventoryMovementId", "feedUsageId")
);

CREATE INDEX "expense_feed_usage_provenance_expense_history_idx"
  ON "expense_feed_usage_provenance"("organizationId", "expenseId", "createdAt", "feedUsageId");
CREATE INDEX "expense_feed_usage_provenance_usage_idx"
  ON "expense_feed_usage_provenance"("organizationId", "farmId", "feedUsageId");

ALTER TABLE "expense_feed_usage_provenance"
  ADD CONSTRAINT "expense_feed_usage_provenance_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "expense_feed_usage_provenance"
  ADD CONSTRAINT "expense_feed_usage_provenance_expenseId_fkey"
  FOREIGN KEY ("organizationId", "expenseId") REFERENCES "expenses"("organizationId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "expense_feed_usage_provenance"
  ADD CONSTRAINT "expense_feed_usage_provenance_receipt_expense_source_fkey"
  FOREIGN KEY ("organizationId", "expenseId", "farmId", "inventoryItemId", "inventoryMovementId")
  REFERENCES "expense_source_references"("organizationId", "expenseId", "sourceFarmId", "inventoryItemId", "inventoryMovementId")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "expense_feed_usage_provenance"
  ADD CONSTRAINT "expense_feed_usage_provenance_feed_usage_scope_fkey"
  FOREIGN KEY ("organizationId", "farmId", "flockId", "inventoryItemId", "feedUsageId")
  REFERENCES "feed_usages"("organizationId", "farmId", "flockId", "inventoryItemId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "expense_feed_usage_provenance"
  ADD CONSTRAINT "expense_feed_usage_provenance_actor_fkey"
  FOREIGN KEY ("organizationId", "actorMembershipId")
  REFERENCES "organization_memberships"("organizationId", "id")
  ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE FUNCTION guard_expense_feed_usage_provenance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expense_status "ExpenseStatus"; usage_reversal UUID;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'expense feed usage provenance is append-only' USING ERRCODE = '55000';
  END IF;
  SELECT e.status INTO expense_status
    FROM "expenses" e
    JOIN "expense_source_references" s
      ON s."organizationId" = e."organizationId" AND s."expenseId" = e.id
    JOIN "inventory_movements" m
      ON m."organizationId" = s."organizationId" AND m.id = s."inventoryMovementId"
    WHERE e."organizationId" = NEW."organizationId"
      AND e.id = NEW."expenseId"
      AND s."sourceFarmId" = NEW."farmId"
      AND s."inventoryItemId" = NEW."inventoryItemId"
      AND s."inventoryMovementId" = NEW."inventoryMovementId"
      AND m.reason = 'RECEIPT';
  SELECT "reversesUsageId" INTO usage_reversal FROM "feed_usages"
    WHERE "organizationId" = NEW."organizationId"
      AND "farmId" = NEW."farmId"
      AND "inventoryItemId" = NEW."inventoryItemId"
      AND id = NEW."feedUsageId";
  IF expense_status IS DISTINCT FROM 'POSTED' OR usage_reversal IS NOT NULL THEN
    RAISE EXCEPTION 'provenance requires a posted receipt expense and original feed usage' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER expense_feed_usage_provenance_guard
  BEFORE INSERT OR UPDATE OR DELETE ON "expense_feed_usage_provenance"
  FOR EACH ROW EXECUTE FUNCTION guard_expense_feed_usage_provenance();
CREATE TRIGGER expense_feed_usage_provenance_no_truncate
  BEFORE TRUNCATE ON "expense_feed_usage_provenance"
  FOR EACH STATEMENT EXECUTE FUNCTION reject_expense_history_mutation();
