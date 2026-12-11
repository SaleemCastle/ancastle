-- M8-03 reserved the run assignment columns until the M8-04 resource
-- directory existed. M8-05 enables its guarded driver/vehicle references.
CREATE OR REPLACE FUNCTION guard_delivery_run() RETURNS trigger LANGUAGE plpgsql AS $$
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
    IF NEW."assignedDriverUserId" IS DISTINCT FROM OLD."assignedDriverUserId" AND NEW."assignedDriverUserId" IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM "delivery_drivers" d WHERE d."organizationId" = NEW."organizationId" AND d."userId" = NEW."assignedDriverUserId" AND d."isActive" AND d."isAvailable") THEN
      RAISE EXCEPTION 'assigned delivery driver is unavailable' USING ERRCODE = '23514';
    END IF;
    IF NEW."assignedVehicleId" IS DISTINCT FROM OLD."assignedVehicleId" AND NEW."assignedVehicleId" IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM "delivery_vehicles" v WHERE v."organizationId" = NEW."organizationId" AND v.id = NEW."assignedVehicleId" AND v."isActive" AND v."isAvailable") THEN
      RAISE EXCEPTION 'assigned delivery vehicle is unavailable' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- With date-only schedules, a resource may serve at most one active run on
-- the same Jamaica local date. These indexes also serialize concurrent API
-- assignment attempts at the database boundary.
CREATE UNIQUE INDEX delivery_runs_active_driver_date_key
  ON "delivery_runs" ("organizationId", "scheduledDate", "assignedDriverUserId")
  WHERE "assignedDriverUserId" IS NOT NULL AND status IN ('PLANNED', 'READY', 'IN_TRANSIT');
CREATE UNIQUE INDEX delivery_runs_active_vehicle_date_key
  ON "delivery_runs" ("organizationId", "scheduledDate", "assignedVehicleId")
  WHERE "assignedVehicleId" IS NOT NULL AND status IN ('PLANNED', 'READY', 'IN_TRANSIT');
