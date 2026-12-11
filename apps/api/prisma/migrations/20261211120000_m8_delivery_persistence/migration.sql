-- CreateEnum
CREATE TYPE "DeliveryMethod" AS ENUM ('DELIVERY', 'PICKUP');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PLANNED', 'READY', 'IN_TRANSIT', 'COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DeliveryEventAction" AS ENUM ('CREATED', 'ASSIGNED', 'UNASSIGNED', 'READY', 'DISPATCH', 'COMPLETE', 'PARTIAL', 'FAIL', 'CANCEL', 'RESCHEDULE');

-- CreateEnum
CREATE TYPE "DeliveryCommandOperation" AS ENUM ('CREATE_RUN', 'ASSIGN_RUN', 'UNASSIGN_RUN', 'READY', 'DISPATCH', 'COMPLETE', 'PARTIAL', 'FAIL', 'CANCEL', 'RESCHEDULE');

-- CreateTable
CREATE TABLE "delivery_runs" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "scheduledDate" DATE NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PLANNED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "assignedDriverUserId" UUID,
    "assignedVehicleId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_stops" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "deliveryRunId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "stopNumber" INTEGER NOT NULL,
    "method" "DeliveryMethod" NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PLANNED',
    "scheduledTime" VARCHAR(5) NOT NULL,
    "deliveryAddress" TEXT,
    "deliveryInstructions" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_stops_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_stop_lines" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "deliveryRunId" UUID NOT NULL,
    "deliveryStopId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "orderLineId" UUID NOT NULL,
    "plannedQuantity" DECIMAL(18,3) NOT NULL,
    "deliveredQuantity" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "unit" "InventoryUnit" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_stop_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_fulfilment_references" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "deliveryRunId" UUID NOT NULL,
    "deliveryStopId" UUID NOT NULL,
    "deliveryStopLineId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "orderLineId" UUID NOT NULL,
    "fulfilmentId" UUID NOT NULL,
    "fulfilmentLineId" UUID NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_fulfilment_references_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_events" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "deliveryRunId" UUID NOT NULL,
    "deliveryStopId" UUID,
    "runVersion" INTEGER NOT NULL,
    "commandKey" UUID NOT NULL,
    "action" "DeliveryEventAction" NOT NULL,
    "fromStatus" "DeliveryStatus",
    "toStatus" "DeliveryStatus" NOT NULL,
    "actorUserId" UUID NOT NULL,
    "actorMembershipId" UUID NOT NULL,
    "reason" TEXT,
    "beforeState" JSONB,
    "afterState" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "delivery_command_receipts" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "deliveryRunId" UUID NOT NULL,
    "deliveryStopId" UUID,
    "operation" "DeliveryCommandOperation" NOT NULL,
    "key" UUID NOT NULL,
    "requestHash" CHAR(64) NOT NULL,
    "hashVersion" INTEGER NOT NULL,
    "runVersion" INTEGER NOT NULL,
    "actorUserId" UUID NOT NULL,
    "actorMembershipId" UUID NOT NULL,
    "responseStatus" INTEGER NOT NULL DEFAULT 200,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "delivery_command_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delivery_runs_scope_schedule_idx" ON "delivery_runs"("organizationId", "farmId", "scheduledDate", "status", "id");

-- CreateIndex
CREATE INDEX "delivery_runs_driver_schedule_idx" ON "delivery_runs"("organizationId", "assignedDriverUserId", "scheduledDate");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_runs_scope_id_key" ON "delivery_runs"("organizationId", "farmId", "id");

-- CreateIndex
CREATE INDEX "delivery_stops_order_scope_idx" ON "delivery_stops"("organizationId", "farmId", "orderId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stops_scope_id_key" ON "delivery_stops"("organizationId", "farmId", "deliveryRunId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stops_order_scope_id_key" ON "delivery_stops"("organizationId", "farmId", "deliveryRunId", "orderId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stops_run_order_key" ON "delivery_stops"("deliveryRunId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stops_run_number_key" ON "delivery_stops"("deliveryRunId", "stopNumber");

-- CreateIndex
CREATE INDEX "delivery_stop_lines_order_scope_idx" ON "delivery_stop_lines"("organizationId", "farmId", "orderId", "orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stop_lines_source_key" ON "delivery_stop_lines"("organizationId", "farmId", "deliveryRunId", "deliveryStopId", "orderId", "orderLineId");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_stop_lines_scope_id_key" ON "delivery_stop_lines"("organizationId", "farmId", "deliveryRunId", "deliveryStopId", "orderId", "orderLineId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_fulfilment_references_fulfilmentLineId_key" ON "delivery_fulfilment_references"("fulfilmentLineId");

-- CreateIndex
CREATE INDEX "delivery_fulfilment_refs_stop_idx" ON "delivery_fulfilment_references"("organizationId", "farmId", "deliveryRunId", "deliveryStopId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "delivery_fulfilment_refs_order_line_idx" ON "delivery_fulfilment_references"("organizationId", "farmId", "orderId", "orderLineId");

-- CreateIndex
CREATE INDEX "delivery_events_run_history_idx" ON "delivery_events"("organizationId", "farmId", "deliveryRunId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "delivery_events_stop_history_idx" ON "delivery_events"("organizationId", "farmId", "deliveryStopId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_events_scope_version_stop_key" ON "delivery_events"("organizationId", "farmId", "deliveryRunId", "runVersion", "deliveryStopId");

-- CreateIndex
CREATE INDEX "delivery_command_receipts_run_idx" ON "delivery_command_receipts"("organizationId", "farmId", "deliveryRunId", "createdAt");

-- CreateIndex
CREATE INDEX "delivery_command_receipts_actor_idx" ON "delivery_command_receipts"("organizationId", "actorMembershipId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_command_receipts_scope_key" ON "delivery_command_receipts"("organizationId", "key");

-- AddForeignKey
ALTER TABLE "delivery_runs" ADD CONSTRAINT "delivery_runs_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_runs" ADD CONSTRAINT "delivery_runs_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_runs" ADD CONSTRAINT "delivery_runs_organizationId_assignedDriverUserId_fkey" FOREIGN KEY ("organizationId", "assignedDriverUserId") REFERENCES "organization_memberships"("organizationId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stops" ADD CONSTRAINT "delivery_stops_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stops" ADD CONSTRAINT "delivery_stops_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stops" ADD CONSTRAINT "delivery_stops_organizationId_farmId_deliveryRunId_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId") REFERENCES "delivery_runs"("organizationId", "farmId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stops" ADD CONSTRAINT "delivery_stops_organizationId_orderId_fkey" FOREIGN KEY ("organizationId", "orderId") REFERENCES "orders"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stop_lines" ADD CONSTRAINT "delivery_stop_lines_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stop_lines" ADD CONSTRAINT "delivery_stop_lines_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stop_lines" ADD CONSTRAINT "delivery_stop_lines_organizationId_farmId_deliveryRunId_de_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId", "deliveryStopId", "orderId") REFERENCES "delivery_stops"("organizationId", "farmId", "deliveryRunId", "id", "orderId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stop_lines" ADD CONSTRAINT "delivery_stop_lines_organizationId_orderId_fkey" FOREIGN KEY ("organizationId", "orderId") REFERENCES "orders"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_stop_lines" ADD CONSTRAINT "delivery_stop_lines_organizationId_orderId_orderLineId_fkey" FOREIGN KEY ("organizationId", "orderId", "orderLineId") REFERENCES "order_lines"("organizationId", "orderId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT "delivery_fulfilment_references_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT "delivery_fulfilment_references_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT "delivery_fulfilment_refs_stop_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId", "deliveryStopId") REFERENCES "delivery_stops"("organizationId", "farmId", "deliveryRunId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT "delivery_fulfilment_refs_stop_line_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId", "deliveryStopId", "orderId", "orderLineId", "deliveryStopLineId") REFERENCES "delivery_stop_lines"("organizationId", "farmId", "deliveryRunId", "deliveryStopId", "orderId", "orderLineId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT "delivery_fulfilment_references_organizationId_orderId_fkey" FOREIGN KEY ("organizationId", "orderId") REFERENCES "orders"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT "delivery_fulfilment_refs_fulfilment_fkey" FOREIGN KEY ("organizationId", "farmId", "orderId", "fulfilmentId") REFERENCES "fulfilments"("organizationId", "farmId", "orderId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT "delivery_fulfilment_refs_fulfilment_line_fkey" FOREIGN KEY ("organizationId", "farmId", "orderId", "orderLineId", "fulfilmentLineId") REFERENCES "fulfilment_lines"("organizationId", "farmId", "orderId", "orderLineId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_run_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId") REFERENCES "delivery_runs"("organizationId", "farmId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_stop_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId", "deliveryStopId") REFERENCES "delivery_stops"("organizationId", "farmId", "deliveryRunId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_events" ADD CONSTRAINT "delivery_events_organizationId_actorMembershipId_fkey" FOREIGN KEY ("organizationId", "actorMembershipId") REFERENCES "organization_memberships"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_command_receipts" ADD CONSTRAINT "delivery_command_receipts_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_command_receipts" ADD CONSTRAINT "delivery_command_receipts_organizationId_farmId_fkey" FOREIGN KEY ("organizationId", "farmId") REFERENCES "farms"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_command_receipts" ADD CONSTRAINT "delivery_command_receipts_run_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId") REFERENCES "delivery_runs"("organizationId", "farmId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_command_receipts" ADD CONSTRAINT "delivery_command_receipts_stop_fkey" FOREIGN KEY ("organizationId", "farmId", "deliveryRunId", "deliveryStopId") REFERENCES "delivery_stops"("organizationId", "farmId", "deliveryRunId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_command_receipts" ADD CONSTRAINT "delivery_command_receipts_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_command_receipts" ADD CONSTRAINT "delivery_command_receipts_organizationId_actorMembershipId_fkey" FOREIGN KEY ("organizationId", "actorMembershipId") REFERENCES "organization_memberships"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Exact quantity, local-time, and lifecycle shape guards. PostgreSQL numeric
-- sorts NaN above ordinary values, so explicitly reject it in every quantity.
ALTER TABLE "delivery_runs" ADD CONSTRAINT delivery_runs_version_positive CHECK ("version" > 0);
-- M8-04 replaces this temporary guard with the tenant-scoped vehicle FK.
ALTER TABLE "delivery_runs" ADD CONSTRAINT delivery_runs_vehicle_not_yet_supported CHECK ("assignedVehicleId" IS NULL);
ALTER TABLE "delivery_stops" ADD CONSTRAINT delivery_stops_number_positive CHECK ("stopNumber" > 0);
ALTER TABLE "delivery_stops" ADD CONSTRAINT delivery_stops_local_time CHECK ("scheduledTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');
ALTER TABLE "delivery_stops" ADD CONSTRAINT delivery_stops_destination_shape CHECK (
  ("method" = 'DELIVERY' AND "deliveryAddress" IS NOT NULL AND length(btrim("deliveryAddress")) BETWEEN 1 AND 500) OR
  ("method" = 'PICKUP' AND "deliveryAddress" IS NULL)
);
ALTER TABLE "delivery_stops" ADD CONSTRAINT delivery_stops_instructions_length CHECK (
  "deliveryInstructions" IS NULL OR length("deliveryInstructions") <= 500
);
ALTER TABLE "delivery_stop_lines" ADD CONSTRAINT delivery_stop_lines_quantity_shape CHECK (
  "plannedQuantity"::text NOT IN ('NaN', 'Infinity', '-Infinity') AND "plannedQuantity" > 0 AND
  "deliveredQuantity"::text NOT IN ('NaN', 'Infinity', '-Infinity') AND "deliveredQuantity" >= 0 AND
  "deliveredQuantity" <= "plannedQuantity" AND
  ("unit" <> 'EACH' OR ("plannedQuantity" = trunc("plannedQuantity") AND "deliveredQuantity" = trunc("deliveredQuantity")))
);
ALTER TABLE "delivery_fulfilment_references" ADD CONSTRAINT delivery_fulfilment_refs_quantity_positive CHECK (
  "quantity"::text NOT IN ('NaN', 'Infinity', '-Infinity') AND "quantity" > 0
);
ALTER TABLE "delivery_events" ADD CONSTRAINT delivery_events_snapshot_shape CHECK (
  jsonb_typeof("afterState") = 'object' AND ("beforeState" IS NULL OR jsonb_typeof("beforeState") = 'object') AND
  (("action" IN ('PARTIAL', 'FAIL', 'CANCEL') AND "reason" IS NOT NULL AND length(btrim("reason")) BETWEEN 1 AND 500) OR
   ("action" NOT IN ('PARTIAL', 'FAIL', 'CANCEL') AND ("reason" IS NULL OR length("reason") <= 500)))
);
ALTER TABLE "delivery_command_receipts" ADD CONSTRAINT delivery_command_receipts_integrity CHECK (
  "requestHash" ~ '^[0-9a-f]{64}$' AND "hashVersion" > 0 AND "runVersion" > 0 AND "responseStatus" BETWEEN 200 AND 299
);
CREATE UNIQUE INDEX delivery_events_one_run_event_per_version
  ON "delivery_events" ("organizationId", "farmId", "deliveryRunId", "runVersion") WHERE "deliveryStopId" IS NULL;

CREATE FUNCTION reject_delivery_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER delivery_events_append_only BEFORE UPDATE OR DELETE ON "delivery_events" FOR EACH ROW EXECUTE FUNCTION reject_delivery_history_mutation();
CREATE TRIGGER delivery_events_no_truncate BEFORE TRUNCATE ON "delivery_events" FOR EACH STATEMENT EXECUTE FUNCTION reject_delivery_history_mutation();
CREATE TRIGGER delivery_fulfilment_refs_append_only BEFORE UPDATE OR DELETE ON "delivery_fulfilment_references" FOR EACH ROW EXECUTE FUNCTION reject_delivery_history_mutation();
CREATE TRIGGER delivery_fulfilment_refs_no_truncate BEFORE TRUNCATE ON "delivery_fulfilment_references" FOR EACH STATEMENT EXECUTE FUNCTION reject_delivery_history_mutation();
CREATE TRIGGER delivery_command_receipts_append_only BEFORE UPDATE OR DELETE ON "delivery_command_receipts" FOR EACH ROW EXECUTE FUNCTION reject_delivery_history_mutation();
CREATE TRIGGER delivery_command_receipts_no_truncate BEFORE TRUNCATE ON "delivery_command_receipts" FOR EACH STATEMENT EXECUTE FUNCTION reject_delivery_history_mutation();

CREATE FUNCTION guard_delivery_run() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'delivery runs cannot be deleted' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."version" <> 1 OR NEW."status" <> 'PLANNED' THEN
      RAISE EXCEPTION 'delivery runs must start planned at version one' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF ROW(NEW."id", NEW."organizationId", NEW."farmId", NEW."createdAt")
       IS DISTINCT FROM ROW(OLD."id", OLD."organizationId", OLD."farmId", OLD."createdAt") THEN
      RAISE EXCEPTION 'delivery run identity is immutable' USING ERRCODE = '55000';
    END IF;
    IF NEW."version" <> OLD."version" + 1 THEN
      RAISE EXCEPTION 'delivery run mutations must advance one version' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW."assignedVehicleId" IS NOT NULL THEN
    RAISE EXCEPTION 'vehicle assignments require the M8-04 vehicle directory' USING ERRCODE = '23514';
  END IF;
  IF NEW."assignedDriverUserId" IS NOT NULL AND (TG_OP = 'INSERT' OR NEW."assignedDriverUserId" IS DISTINCT FROM OLD."assignedDriverUserId") AND NOT EXISTS (
    SELECT 1 FROM "organization_memberships" m JOIN "users" u ON u."id" = m."userId"
    WHERE m."organizationId" = NEW."organizationId" AND m."userId" = NEW."assignedDriverUserId" AND m."isActive" AND u."isActive"
  ) THEN
    RAISE EXCEPTION 'delivery driver must be an active organization member' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_runs_guard BEFORE INSERT OR UPDATE OR DELETE ON "delivery_runs" FOR EACH ROW EXECUTE FUNCTION guard_delivery_run();
CREATE TRIGGER delivery_runs_no_truncate BEFORE TRUNCATE ON "delivery_runs" FOR EACH STATEMENT EXECUTE FUNCTION reject_delivery_history_mutation();

CREATE FUNCTION guard_delivery_stop() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE run_status "DeliveryStatus"; order_state "OrderState";
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'delivery stops cannot be deleted' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT status INTO run_status FROM "delivery_runs"
      WHERE "organizationId" = NEW."organizationId" AND "farmId" = NEW."farmId" AND id = NEW."deliveryRunId" FOR UPDATE;
    SELECT "commercialState" INTO order_state FROM "orders"
      WHERE "organizationId" = NEW."organizationId" AND id = NEW."orderId" FOR UPDATE;
    IF run_status <> 'PLANNED' OR order_state <> 'CONFIRMED' THEN
      RAISE EXCEPTION 'delivery stops require a planned run and confirmed order' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF ROW(NEW.id, NEW."organizationId", NEW."farmId", NEW."deliveryRunId", NEW."orderId", NEW."stopNumber", NEW.method, NEW."createdAt")
       IS DISTINCT FROM ROW(OLD.id, OLD."organizationId", OLD."farmId", OLD."deliveryRunId", OLD."orderId", OLD."stopNumber", OLD.method, OLD."createdAt") THEN
      RAISE EXCEPTION 'delivery stop identity is immutable' USING ERRCODE = '55000';
    END IF;
    IF ROW(NEW."scheduledTime", NEW."deliveryAddress", NEW."deliveryInstructions") IS DISTINCT FROM
       ROW(OLD."scheduledTime", OLD."deliveryAddress", OLD."deliveryInstructions") AND OLD.status NOT IN ('PLANNED', 'READY') THEN
      RAISE EXCEPTION 'delivery details can only be rescheduled before dispatch' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_stops_guard BEFORE INSERT OR UPDATE OR DELETE ON "delivery_stops" FOR EACH ROW EXECUTE FUNCTION guard_delivery_stop();
CREATE TRIGGER delivery_stops_no_truncate BEFORE TRUNCATE ON "delivery_stops" FOR EACH STATEMENT EXECUTE FUNCTION reject_delivery_history_mutation();

CREATE FUNCTION delivery_active_reservations(org_id uuid, order_line_id uuid, exclude_line_id uuid DEFAULT NULL) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE(sum(sl."plannedQuantity" - sl."deliveredQuantity"), 0)
  FROM "delivery_stop_lines" sl
  JOIN "delivery_stops" s ON s."organizationId" = sl."organizationId" AND s."farmId" = sl."farmId"
    AND s."deliveryRunId" = sl."deliveryRunId" AND s.id = sl."deliveryStopId"
  JOIN "delivery_runs" r ON r."organizationId" = s."organizationId" AND r."farmId" = s."farmId" AND r.id = s."deliveryRunId"
  WHERE sl."organizationId" = org_id AND sl."orderLineId" = order_line_id
    AND (exclude_line_id IS NULL OR sl.id <> exclude_line_id)
    AND s.status IN ('PLANNED', 'READY', 'IN_TRANSIT') AND r.status IN ('PLANNED', 'READY', 'IN_TRANSIT')
$$;

CREATE FUNCTION guard_delivery_stop_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE demand "order_lines"%ROWTYPE; order_state "OrderState"; stop_status "DeliveryStatus"; run_status "DeliveryStatus";
DECLARE fulfilled numeric; reserved numeric; this_reservation numeric;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'delivery stop lines cannot be deleted' USING ERRCODE = '55000'; END IF;
  PERFORM 1 FROM "orders" WHERE "organizationId" = NEW."organizationId" AND id = NEW."orderId" FOR UPDATE;
  SELECT * INTO demand FROM "order_lines" WHERE "organizationId" = NEW."organizationId" AND "orderId" = NEW."orderId" AND id = NEW."orderLineId" FOR UPDATE;
  SELECT "commercialState" INTO order_state FROM "orders" WHERE "organizationId" = NEW."organizationId" AND id = NEW."orderId";
  SELECT s.status, r.status INTO stop_status, run_status FROM "delivery_stops" s JOIN "delivery_runs" r
    ON r."organizationId" = s."organizationId" AND r."farmId" = s."farmId" AND r.id = s."deliveryRunId"
    WHERE s."organizationId" = NEW."organizationId" AND s."farmId" = NEW."farmId" AND s."deliveryRunId" = NEW."deliveryRunId" AND s.id = NEW."deliveryStopId";
  IF demand.id IS NULL OR demand."isRemoved" OR order_state <> 'CONFIRMED' OR demand.unit <> NEW.unit THEN
    RAISE EXCEPTION 'delivery quantity must match an active line on a confirmed order' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'UPDATE' AND ROW(NEW.id, NEW."organizationId", NEW."farmId", NEW."deliveryRunId", NEW."deliveryStopId", NEW."orderId", NEW."orderLineId", NEW."plannedQuantity", NEW.unit, NEW."createdAt")
     IS DISTINCT FROM ROW(OLD.id, OLD."organizationId", OLD."farmId", OLD."deliveryRunId", OLD."deliveryStopId", OLD."orderId", OLD."orderLineId", OLD."plannedQuantity", OLD.unit, OLD."createdAt") THEN
    RAISE EXCEPTION 'delivery plan identity and quantity are immutable' USING ERRCODE = '55000';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW."deliveredQuantity" < OLD."deliveredQuantity" THEN
    RAISE EXCEPTION 'delivered quantity is corrected through append-only fulfilment history' USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(sum(CASE WHEN f.kind = 'POSTING' THEN fl.quantity ELSE -fl.quantity END), 0)
    INTO fulfilled FROM "fulfilment_lines" fl JOIN "fulfilments" f
      ON f."organizationId" = fl."organizationId" AND f."farmId" = fl."farmId" AND f."orderId" = fl."orderId" AND f.id = fl."fulfilmentId"
    WHERE fl."organizationId" = NEW."organizationId" AND fl."orderId" = NEW."orderId" AND fl."orderLineId" = NEW."orderLineId";
  reserved := delivery_active_reservations(NEW."organizationId", NEW."orderLineId", CASE WHEN TG_OP = 'UPDATE' THEN OLD.id ELSE NULL END);
  this_reservation := CASE WHEN stop_status IN ('PLANNED', 'READY', 'IN_TRANSIT') AND run_status IN ('PLANNED', 'READY', 'IN_TRANSIT')
    THEN NEW."plannedQuantity" - NEW."deliveredQuantity" ELSE 0 END;
  IF fulfilled < 0 OR fulfilled + reserved + this_reservation > demand."orderedQuantity" THEN
    RAISE EXCEPTION 'delivery reservations exceed remaining order demand' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_stop_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON "delivery_stop_lines" FOR EACH ROW EXECUTE FUNCTION guard_delivery_stop_line();
CREATE TRIGGER delivery_stop_lines_no_truncate BEFORE TRUNCATE ON "delivery_stop_lines" FOR EACH STATEMENT EXECUTE FUNCTION reject_delivery_history_mutation();

-- M5 fulfilments share the order lock with delivery reservations. A direct
-- fulfilment cannot consume quantities already reserved for an active run.
CREATE FUNCTION guard_fulfilment_against_delivery_reservations() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE demand "order_lines"%ROWTYPE; fulfilled numeric; reserved numeric;
BEGIN
  IF NEW."reversesLineId" IS NOT NULL THEN RETURN NEW; END IF;
  PERFORM 1 FROM "orders" WHERE "organizationId" = NEW."organizationId" AND id = NEW."orderId" FOR UPDATE;
  SELECT * INTO demand FROM "order_lines" WHERE "organizationId" = NEW."organizationId" AND "orderId" = NEW."orderId" AND id = NEW."orderLineId" FOR UPDATE;
  IF demand.id IS NULL THEN RETURN NEW; END IF;
  SELECT COALESCE(sum(CASE WHEN f.kind = 'POSTING' THEN fl.quantity ELSE -fl.quantity END), 0)
    INTO fulfilled FROM "fulfilment_lines" fl JOIN "fulfilments" f
      ON f."organizationId" = fl."organizationId" AND f."farmId" = fl."farmId" AND f."orderId" = fl."orderId" AND f.id = fl."fulfilmentId"
    WHERE fl."organizationId" = NEW."organizationId" AND fl."orderId" = NEW."orderId" AND fl."orderLineId" = NEW."orderLineId";
  reserved := delivery_active_reservations(NEW."organizationId", NEW."orderLineId");
  IF fulfilled + NEW.quantity + reserved > demand."orderedQuantity" THEN
    RAISE EXCEPTION 'fulfilment exceeds remaining demand after delivery reservations' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_reservations_guard_fulfilment BEFORE INSERT ON "fulfilment_lines" FOR EACH ROW EXECUTE FUNCTION guard_fulfilment_against_delivery_reservations();

CREATE FUNCTION guard_delivery_order_line_update() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE fulfilled numeric; reserved numeric;
BEGIN
  IF ROW(NEW."orderedQuantity", NEW.unit, NEW."isRemoved") IS NOT DISTINCT FROM ROW(OLD."orderedQuantity", OLD.unit, OLD."isRemoved") THEN RETURN NEW; END IF;
  PERFORM 1 FROM "orders" WHERE "organizationId" = NEW."organizationId" AND id = NEW."orderId" FOR UPDATE;
  SELECT COALESCE(sum(CASE WHEN f.kind = 'POSTING' THEN fl.quantity ELSE -fl.quantity END), 0)
    INTO fulfilled FROM "fulfilment_lines" fl JOIN "fulfilments" f
      ON f."organizationId" = fl."organizationId" AND f."farmId" = fl."farmId" AND f."orderId" = fl."orderId" AND f.id = fl."fulfilmentId"
    WHERE fl."organizationId" = NEW."organizationId" AND fl."orderId" = NEW."orderId" AND fl."orderLineId" = NEW.id;
  reserved := delivery_active_reservations(NEW."organizationId", NEW.id);
  IF NEW."unit" IS DISTINCT FROM OLD."unit" AND EXISTS (
    SELECT 1 FROM "delivery_stop_lines" WHERE "organizationId" = NEW."organizationId" AND "orderId" = NEW."orderId" AND "orderLineId" = NEW.id
  ) THEN RAISE EXCEPTION 'order line unit is referenced by delivery history' USING ERRCODE = '23514'; END IF;
  IF (NEW."isRemoved" AND reserved > 0) OR fulfilled + reserved > NEW."orderedQuantity" THEN
    RAISE EXCEPTION 'order amendment conflicts with fulfilment or delivery reservations' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER orders_lines_delivery_reservation_guard BEFORE UPDATE ON "order_lines" FOR EACH ROW EXECUTE FUNCTION guard_delivery_order_line_update();

CREATE FUNCTION guard_delivery_fulfilment_reference() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allocation record; run_status "DeliveryStatus"; stop_status "DeliveryStatus";
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'delivery fulfilment references are append-only' USING ERRCODE = '55000'; END IF;
  SELECT fl.quantity, fl."reversesLineId", f.kind AS fulfilment_kind INTO allocation
    FROM "fulfilment_lines" fl JOIN "fulfilments" f
      ON f."organizationId" = fl."organizationId" AND f."farmId" = fl."farmId" AND f."orderId" = fl."orderId" AND f.id = fl."fulfilmentId"
    WHERE fl."organizationId" = NEW."organizationId" AND fl."farmId" = NEW."farmId" AND fl."orderId" = NEW."orderId" AND fl.id = NEW."fulfilmentLineId" FOR UPDATE OF fl, f;
  SELECT r.status, s.status INTO run_status, stop_status FROM "delivery_runs" r JOIN "delivery_stops" s
    ON s."organizationId" = r."organizationId" AND s."farmId" = r."farmId" AND s."deliveryRunId" = r.id
    WHERE r."organizationId" = NEW."organizationId" AND r."farmId" = NEW."farmId" AND r.id = NEW."deliveryRunId" AND s.id = NEW."deliveryStopId";
  IF allocation.quantity IS NULL OR allocation."reversesLineId" IS NOT NULL OR allocation.fulfilment_kind <> 'POSTING' OR
     allocation.quantity <> NEW.quantity OR run_status NOT IN ('READY', 'IN_TRANSIT') OR stop_status NOT IN ('READY', 'IN_TRANSIT') THEN
    RAISE EXCEPTION 'delivery reference must match a positive M5 posting at customer handover' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_fulfilment_references_guard BEFORE INSERT OR UPDATE OR DELETE ON "delivery_fulfilment_references" FOR EACH ROW EXECUTE FUNCTION guard_delivery_fulfilment_reference();

CREATE FUNCTION assert_delivery_stop_line_reconciles() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE line_id uuid; org_id uuid; planned numeric; delivered numeric; referenced numeric;
BEGIN
  IF TG_TABLE_NAME = 'delivery_stop_lines' THEN line_id := COALESCE(NEW.id, OLD.id); org_id := COALESCE(NEW."organizationId", OLD."organizationId");
  ELSE line_id := COALESCE(NEW."deliveryStopLineId", OLD."deliveryStopLineId"); org_id := COALESCE(NEW."organizationId", OLD."organizationId"); END IF;
  SELECT "plannedQuantity", "deliveredQuantity" INTO planned, delivered FROM "delivery_stop_lines" WHERE "organizationId" = org_id AND id = line_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COALESCE(sum(quantity), 0) INTO referenced FROM "delivery_fulfilment_references" WHERE "organizationId" = org_id AND "deliveryStopLineId" = line_id;
  IF delivered <> referenced OR delivered > planned THEN
    RAISE EXCEPTION 'delivery quantity must reconcile exactly to M5 fulfilment references' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER delivery_stop_lines_reconcile AFTER INSERT OR UPDATE ON "delivery_stop_lines" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_delivery_stop_line_reconciles();
CREATE CONSTRAINT TRIGGER delivery_fulfilment_references_reconcile AFTER INSERT ON "delivery_fulfilment_references" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_delivery_stop_line_reconciles();

CREATE FUNCTION guard_delivery_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE run_row "delivery_runs"%ROWTYPE; stop_row "delivery_stops"%ROWTYPE; latest_version integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'delivery events are append-only' USING ERRCODE = '55000'; END IF;
  SELECT * INTO run_row FROM "delivery_runs" WHERE "organizationId" = NEW."organizationId" AND "farmId" = NEW."farmId" AND id = NEW."deliveryRunId" FOR UPDATE;
  IF NOT FOUND OR run_row."version" <> NEW."runVersion" THEN RAISE EXCEPTION 'delivery event must match the current run version' USING ERRCODE = '23514'; END IF;
  SELECT COALESCE(max(e."runVersion"), 0) INTO latest_version FROM "delivery_events" e
    WHERE e."organizationId" = NEW."organizationId" AND e."farmId" = NEW."farmId" AND e."deliveryRunId" = NEW."deliveryRunId";
  IF (latest_version = 0 AND NEW."runVersion" <> 1) OR
     (latest_version > 0 AND NEW."runVersion" NOT IN (latest_version, latest_version + 1)) OR
     (NEW."runVersion" = latest_version AND NOT EXISTS (
       SELECT 1 FROM "delivery_events" e WHERE e."organizationId" = NEW."organizationId" AND e."farmId" = NEW."farmId"
         AND e."deliveryRunId" = NEW."deliveryRunId" AND e."runVersion" = NEW."runVersion" AND e."commandKey" = NEW."commandKey"
     )) THEN
    RAISE EXCEPTION 'delivery events in one run version must belong to one advancing idempotent command' USING ERRCODE = '23514';
  END IF;
  IF NEW."deliveryStopId" IS NULL THEN
    IF run_row.status <> NEW."toStatus" THEN RAISE EXCEPTION 'run event status must match the run' USING ERRCODE = '23514'; END IF;
    IF NEW."afterState"->>'scheduledDate' IS DISTINCT FROM run_row."scheduledDate"::text OR
       NEW."afterState"->>'assignedDriverUserId' IS DISTINCT FROM run_row."assignedDriverUserId"::text OR
       NEW."afterState"->>'assignedVehicleId' IS DISTINCT FROM run_row."assignedVehicleId"::text THEN
      RAISE EXCEPTION 'run event must snapshot its schedule and assignment' USING ERRCODE = '23514';
    END IF;
  ELSE
    SELECT * INTO stop_row FROM "delivery_stops" WHERE "organizationId" = NEW."organizationId" AND "farmId" = NEW."farmId"
      AND "deliveryRunId" = NEW."deliveryRunId" AND id = NEW."deliveryStopId";
    IF NOT FOUND OR stop_row.status <> NEW."toStatus" OR NEW."afterState"->>'scheduledTime' IS DISTINCT FROM stop_row."scheduledTime" THEN
      RAISE EXCEPTION 'stop event must match the current stop status and schedule' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM "organization_memberships" m JOIN "users" u ON u.id = m."userId"
    WHERE m."organizationId" = NEW."organizationId" AND m.id = NEW."actorMembershipId" AND m."userId" = NEW."actorUserId" AND m."isActive" AND u."isActive"
  ) THEN RAISE EXCEPTION 'delivery event actor must be an active scoped member' USING ERRCODE = '23514'; END IF;
  IF NOT (
    (NEW.action = 'CREATED' AND NEW."deliveryStopId" IS NULL AND NEW."fromStatus" IS NULL AND NEW."toStatus" = 'PLANNED') OR
    (NEW.action IN ('ASSIGNED', 'UNASSIGNED') AND NEW."deliveryStopId" IS NULL AND NEW."fromStatus" = NEW."toStatus") OR
    (NEW.action = 'READY' AND NEW."fromStatus" = 'PLANNED' AND NEW."toStatus" = 'READY') OR
    (NEW.action = 'DISPATCH' AND NEW."fromStatus" = 'READY' AND NEW."toStatus" = 'IN_TRANSIT') OR
    (NEW.action = 'COMPLETE' AND NEW."fromStatus" IN ('READY', 'IN_TRANSIT') AND NEW."toStatus" = 'COMPLETED') OR
    (NEW.action = 'PARTIAL' AND NEW."fromStatus" = 'IN_TRANSIT' AND NEW."toStatus" = 'PARTIALLY_COMPLETED') OR
    (NEW.action = 'FAIL' AND NEW."fromStatus" IN ('READY', 'IN_TRANSIT') AND NEW."toStatus" = 'FAILED') OR
    (NEW.action = 'CANCEL' AND NEW."fromStatus" IN ('PLANNED', 'READY') AND NEW."toStatus" = 'CANCELLED') OR
    (NEW.action = 'RESCHEDULE' AND NEW."fromStatus" = NEW."toStatus" AND NEW."fromStatus" IN ('PLANNED', 'READY'))
  ) THEN RAISE EXCEPTION 'delivery event action does not describe a permitted lifecycle transition' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_events_guard BEFORE INSERT OR UPDATE OR DELETE ON "delivery_events" FOR EACH ROW EXECUTE FUNCTION guard_delivery_event();

CREATE FUNCTION assert_delivery_run_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE org_id uuid; farm_id uuid; run_id uuid; run_row "delivery_runs"%ROWTYPE; event_row "delivery_events"%ROWTYPE;
BEGIN
  IF TG_TABLE_NAME = 'delivery_events' THEN org_id := NEW."organizationId"; farm_id := NEW."farmId"; run_id := NEW."deliveryRunId";
  ELSE org_id := NEW."organizationId"; farm_id := NEW."farmId"; run_id := NEW.id; END IF;
  SELECT * INTO run_row FROM "delivery_runs" WHERE "organizationId" = org_id AND "farmId" = farm_id AND id = run_id;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'delivery_runs' THEN
    SELECT * INTO event_row FROM "delivery_events" e WHERE e."organizationId" = org_id AND e."farmId" = farm_id
      AND e."deliveryRunId" = run_id AND e."runVersion" = NEW.version AND e."deliveryStopId" IS NULL;
    IF NOT FOUND AND NOT EXISTS (
      SELECT 1 FROM "delivery_events" e WHERE e."organizationId" = org_id AND e."farmId" = farm_id AND e."deliveryRunId" = run_id AND e."runVersion" = NEW.version
    ) THEN
      RAISE EXCEPTION 'every committed run version requires immutable lifecycle history' USING ERRCODE = '23514';
    END IF;
    IF TG_OP = 'INSERT' THEN
      IF event_row.action IS DISTINCT FROM 'CREATED' OR event_row."fromStatus" IS NOT NULL OR event_row."toStatus" IS DISTINCT FROM NEW.status THEN
        RAISE EXCEPTION 'new runs require a creation event matching their initial status' USING ERRCODE = '23514';
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF event_row.action IS NULL OR event_row."fromStatus" IS DISTINCT FROM OLD.status OR event_row."toStatus" IS DISTINCT FROM NEW.status THEN
        RAISE EXCEPTION 'run status changes require an event matching the prior and next state' USING ERRCODE = '23514';
      END IF;
    ELSIF NEW."assignedDriverUserId" IS DISTINCT FROM OLD."assignedDriverUserId" OR NEW."assignedVehicleId" IS DISTINCT FROM OLD."assignedVehicleId" THEN
      IF ((NEW."assignedDriverUserId" IS NOT NULL OR NEW."assignedVehicleId" IS NOT NULL) AND event_row.action IS DISTINCT FROM 'ASSIGNED') OR
         (NEW."assignedDriverUserId" IS NULL AND NEW."assignedVehicleId" IS NULL AND event_row.action IS DISTINCT FROM 'UNASSIGNED')
         OR event_row."fromStatus" IS DISTINCT FROM OLD.status OR event_row."toStatus" IS DISTINCT FROM NEW.status THEN
        RAISE EXCEPTION 'assignment changes require a matching assignment event' USING ERRCODE = '23514';
      END IF;
    ELSIF NEW."scheduledDate" IS DISTINCT FROM OLD."scheduledDate" THEN
      IF event_row.action IS DISTINCT FROM 'RESCHEDULE' OR event_row."fromStatus" IS DISTINCT FROM OLD.status OR event_row."toStatus" IS DISTINCT FROM NEW.status THEN
        RAISE EXCEPTION 'run reschedules require a matching event' USING ERRCODE = '23514';
      END IF;
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM "delivery_events" e WHERE e."organizationId" = org_id AND e."farmId" = farm_id AND e."deliveryRunId" = run_id AND e."runVersion" = run_row.version) THEN
      RAISE EXCEPTION 'every committed run version requires immutable lifecycle history' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF run_row.status IN ('COMPLETED', 'PARTIALLY_COMPLETED', 'FAILED', 'CANCELLED') AND EXISTS (
    SELECT 1 FROM "delivery_stops" s WHERE s."organizationId" = org_id AND s."farmId" = farm_id AND s."deliveryRunId" = run_id AND s.status IN ('PLANNED', 'READY', 'IN_TRANSIT')
  ) THEN RAISE EXCEPTION 'terminal run cannot contain active stops' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER delivery_runs_history_consistent AFTER INSERT OR UPDATE ON "delivery_runs" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_delivery_run_history();
CREATE CONSTRAINT TRIGGER delivery_events_history_consistent AFTER INSERT ON "delivery_events" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_delivery_run_history();

CREATE FUNCTION assert_delivery_stop_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE run_version integer; event_row "delivery_events"%ROWTYPE;
BEGIN
  SELECT "version" INTO run_version FROM "delivery_runs" WHERE "organizationId" = NEW."organizationId" AND "farmId" = NEW."farmId" AND id = NEW."deliveryRunId";
  SELECT * INTO event_row FROM "delivery_events" e WHERE e."organizationId" = NEW."organizationId" AND e."farmId" = NEW."farmId" AND e."deliveryRunId" = NEW."deliveryRunId"
    AND e."deliveryStopId" = NEW.id AND e."runVersion" = run_version;
  IF NOT FOUND OR event_row."toStatus" IS DISTINCT FROM NEW.status OR event_row."fromStatus" IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'every delivery stop mutation requires an event matching its prior and next state' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW."scheduledTime", NEW."deliveryAddress", NEW."deliveryInstructions") IS DISTINCT FROM ROW(OLD."scheduledTime", OLD."deliveryAddress", OLD."deliveryInstructions") AND event_row.action IS DISTINCT FROM 'RESCHEDULE' THEN
    RAISE EXCEPTION 'stop schedule or address changes require a reschedule event' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER delivery_stops_history_consistent AFTER UPDATE ON "delivery_stops" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_delivery_stop_history();

CREATE FUNCTION guard_delivery_command_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE run_version integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'delivery command receipts are immutable' USING ERRCODE = '55000'; END IF;
  SELECT "version" INTO run_version FROM "delivery_runs" WHERE "organizationId" = NEW."organizationId" AND "farmId" = NEW."farmId" AND id = NEW."deliveryRunId";
  IF run_version <> NEW."runVersion" OR NOT EXISTS (
    SELECT 1 FROM "organization_memberships" m JOIN "users" u ON u.id = m."userId"
    WHERE m."organizationId" = NEW."organizationId" AND m.id = NEW."actorMembershipId" AND m."userId" = NEW."actorUserId" AND m."isActive" AND u."isActive"
  ) THEN RAISE EXCEPTION 'delivery receipt must match its current run and active actor' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_command_receipts_guard BEFORE INSERT OR UPDATE OR DELETE ON "delivery_command_receipts" FOR EACH ROW EXECUTE FUNCTION guard_delivery_command_receipt();

CREATE FUNCTION assert_delivery_command_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected_action "DeliveryEventAction";
BEGIN
  expected_action := CASE NEW.operation
    WHEN 'CREATE_RUN' THEN 'CREATED'::"DeliveryEventAction"
    WHEN 'ASSIGN_RUN' THEN 'ASSIGNED'::"DeliveryEventAction"
    WHEN 'UNASSIGN_RUN' THEN 'UNASSIGNED'::"DeliveryEventAction"
    WHEN 'READY' THEN 'READY'::"DeliveryEventAction"
    WHEN 'DISPATCH' THEN 'DISPATCH'::"DeliveryEventAction"
    WHEN 'COMPLETE' THEN 'COMPLETE'::"DeliveryEventAction"
    WHEN 'PARTIAL' THEN 'PARTIAL'::"DeliveryEventAction"
    WHEN 'FAIL' THEN 'FAIL'::"DeliveryEventAction"
    WHEN 'CANCEL' THEN 'CANCEL'::"DeliveryEventAction"
    WHEN 'RESCHEDULE' THEN 'RESCHEDULE'::"DeliveryEventAction"
  END;
  IF NOT EXISTS (
    SELECT 1 FROM "delivery_events" e WHERE e."organizationId" = NEW."organizationId" AND e."farmId" = NEW."farmId" AND e."deliveryRunId" = NEW."deliveryRunId"
      AND e."runVersion" = NEW."runVersion" AND e."commandKey" = NEW.key AND e.action = expected_action AND e."actorUserId" = NEW."actorUserId" AND e."actorMembershipId" = NEW."actorMembershipId"
  ) THEN RAISE EXCEPTION 'delivery command receipt must reference its successful event' USING ERRCODE = '23514'; END IF;
  RETURN NULL;
END;
$$;
CREATE CONSTRAINT TRIGGER delivery_command_receipts_event_consistent AFTER INSERT ON "delivery_command_receipts" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_delivery_command_receipt();

