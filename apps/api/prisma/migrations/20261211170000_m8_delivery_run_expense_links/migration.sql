CREATE UNIQUE INDEX "expenses_scope_farm_id_key" ON "expenses"("organizationId", "farmId", "id");

CREATE TABLE "delivery_run_expense_links" (
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "expenseId" UUID NOT NULL,
    "deliveryRunId" UUID NOT NULL,
    "linkedByMembershipId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_run_expense_links_pkey" PRIMARY KEY ("organizationId", "expenseId"),
    CONSTRAINT "delivery_run_expense_links_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "delivery_run_expense_links_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "delivery_run_expense_links_organizationId_farmId_expenseId_fkey" FOREIGN KEY ("organizationId", "farmId", "expenseId") REFERENCES "expenses"("organizationId", "farmId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "delivery_run_expense_links_organizationId_farmId_deliveryR_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId") REFERENCES "delivery_runs"("organizationId", "farmId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "delivery_run_expense_links_organizationId_linkedByMembersh_fkey" FOREIGN KEY ("organizationId", "linkedByMembershipId") REFERENCES "organization_memberships"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX "delivery_run_expense_links_organizationId_farmId_deliveryRu_idx" ON "delivery_run_expense_links"("organizationId", "farmId", "deliveryRunId", "createdAt");

CREATE UNIQUE INDEX "delivery_run_expense_links_expense_scope_key" ON "delivery_run_expense_links"("organizationId", "farmId", "expenseId");

CREATE FUNCTION "enforce_delivery_run_expense_link"() RETURNS trigger AS $$
BEGIN
    IF TG_OP = 'UPDATE' OR TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'delivery run expense links are immutable' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM "expenses" e
        WHERE e."organizationId" = NEW."organizationId"
          AND e."farmId" = NEW."farmId"
          AND e.id = NEW."expenseId"
          AND e."attribution" = 'FARM'
          AND e."status" = 'POSTED'
    ) THEN
        RAISE EXCEPTION 'only posted farm-attributed expenses can be linked' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "delivery_run_expense_links_immutable_and_eligible"
BEFORE INSERT OR UPDATE OR DELETE ON "delivery_run_expense_links"
FOR EACH ROW EXECUTE FUNCTION "enforce_delivery_run_expense_link"();
