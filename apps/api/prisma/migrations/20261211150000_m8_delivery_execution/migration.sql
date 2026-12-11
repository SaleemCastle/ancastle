-- A run can contain several pickup stops completed from READY. If a later stop
-- fails, the aggregate run result is PARTIALLY_COMPLETED even though its prior
-- run state is READY; stop-level PARTIAL still requires dispatch.
CREATE OR REPLACE FUNCTION guard_delivery_event() RETURNS trigger LANGUAGE plpgsql AS $$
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
    (NEW.action = 'PARTIAL' AND NEW."toStatus" = 'PARTIALLY_COMPLETED' AND
      ((NEW."deliveryStopId" IS NOT NULL AND NEW."fromStatus" = 'IN_TRANSIT') OR
       (NEW."deliveryStopId" IS NULL AND NEW."fromStatus" IN ('READY', 'IN_TRANSIT')))) OR
    (NEW.action = 'FAIL' AND NEW."fromStatus" IN ('READY', 'IN_TRANSIT') AND NEW."toStatus" = 'FAILED') OR
    (NEW.action = 'CANCEL' AND NEW."fromStatus" IN ('PLANNED', 'READY') AND NEW."toStatus" = 'CANCELLED') OR
    (NEW.action = 'RESCHEDULE' AND NEW."fromStatus" = NEW."toStatus" AND NEW."fromStatus" IN ('PLANNED', 'READY'))
  ) THEN RAISE EXCEPTION 'delivery event action does not describe a permitted lifecycle transition' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END;
$$;
