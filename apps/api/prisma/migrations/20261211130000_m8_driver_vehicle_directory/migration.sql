-- DropForeignKey
ALTER TABLE "delivery_runs" DROP CONSTRAINT "delivery_runs_organizationId_assignedDriverUserId_fkey";

-- CreateTable
CREATE TABLE "delivery_drivers" (
    "organizationId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_drivers_pkey" PRIMARY KEY ("organizationId","userId")
);

-- CreateTable
CREATE TABLE "delivery_vehicles" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "registrationCode" VARCHAR(32) NOT NULL,
    "make" VARCHAR(80),
    "model" VARCHAR(80),
    "capacity" DECIMAL(18,3),
    "capacityUnit" "InventoryUnit",
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "delivery_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "delivery_drivers_org_status_idx" ON "delivery_drivers"("organizationId", "isActive", "isAvailable", "userId");

-- CreateIndex
CREATE INDEX "delivery_vehicles_org_status_idx" ON "delivery_vehicles"("organizationId", "isActive", "isAvailable", "registrationCode");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_vehicles_scope_id_key" ON "delivery_vehicles"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "delivery_vehicles_org_registration_key" ON "delivery_vehicles"("organizationId", "registrationCode");

-- AddForeignKey
ALTER TABLE "delivery_runs" ADD CONSTRAINT "delivery_runs_organizationId_assignedDriverUserId_fkey" FOREIGN KEY ("organizationId", "assignedDriverUserId") REFERENCES "delivery_drivers"("organizationId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_runs" ADD CONSTRAINT "delivery_runs_organizationId_assignedVehicleId_fkey" FOREIGN KEY ("organizationId", "assignedVehicleId") REFERENCES "delivery_vehicles"("organizationId", "id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_drivers" ADD CONSTRAINT "delivery_drivers_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_drivers" ADD CONSTRAINT "delivery_drivers_organizationId_userId_fkey" FOREIGN KEY ("organizationId", "userId") REFERENCES "organization_memberships"("organizationId", "userId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "delivery_vehicles" ADD CONSTRAINT "delivery_vehicles_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE "delivery_vehicles"
  ADD CONSTRAINT "delivery_vehicles_capacity_pair_check"
  CHECK (("capacity" IS NULL) = ("capacityUnit" IS NULL)),
  ADD CONSTRAINT "delivery_vehicles_capacity_positive_check"
  CHECK ("capacity" IS NULL OR ("capacity" > 0 AND "capacity" < 'Infinity'::numeric)),
  ADD CONSTRAINT "delivery_vehicles_active_availability_check"
  CHECK (NOT "isAvailable" OR "isActive");

ALTER TABLE "delivery_vehicles"
  ADD CONSTRAINT "delivery_vehicles_registration_normalized_check"
  CHECK ("registrationCode" = upper(btrim("registrationCode")) AND length("registrationCode") > 0);

ALTER TABLE "delivery_drivers"
  ADD CONSTRAINT "delivery_drivers_active_availability_check"
  CHECK (NOT "isAvailable" OR "isActive");

CREATE FUNCTION guard_delivery_driver_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."isActive" OR NEW."isAvailable" THEN
    IF NOT EXISTS (
      SELECT 1 FROM "organization_memberships" m JOIN "users" u ON u.id = m."userId"
      WHERE m."organizationId" = NEW."organizationId" AND m."userId" = NEW."userId"
        AND m."isActive" AND u."isActive"
      FOR UPDATE OF m, u
    ) THEN
      RAISE EXCEPTION 'delivery driver requires an active organization membership and user' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF (NOT NEW."isActive" OR NOT NEW."isAvailable") AND EXISTS (
    SELECT 1 FROM "delivery_runs" r
    WHERE r."organizationId" = NEW."organizationId" AND r."assignedDriverUserId" = NEW."userId"
      AND r.status IN ('PLANNED', 'READY', 'IN_TRANSIT')
  ) THEN
    RAISE EXCEPTION 'unassign active delivery runs before disabling a driver' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_drivers_status_guard BEFORE INSERT OR UPDATE ON "delivery_drivers"
FOR EACH ROW EXECUTE FUNCTION guard_delivery_driver_status();

CREATE FUNCTION guard_delivery_vehicle_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NOT NEW."isActive" OR NOT NEW."isAvailable") AND EXISTS (
    SELECT 1 FROM "delivery_runs" r
    WHERE r."organizationId" = NEW."organizationId" AND r."assignedVehicleId" = NEW.id
      AND r.status IN ('PLANNED', 'READY', 'IN_TRANSIT')
  ) THEN
    RAISE EXCEPTION 'unassign active delivery runs before disabling a vehicle' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_vehicles_status_guard BEFORE INSERT OR UPDATE ON "delivery_vehicles"
FOR EACH ROW EXECUTE FUNCTION guard_delivery_vehicle_status();

CREATE FUNCTION guard_delivery_run_assignment_resources() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."assignedDriverUserId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "delivery_drivers" d
    JOIN "organization_memberships" m ON m."organizationId" = d."organizationId" AND m."userId" = d."userId"
    JOIN "users" u ON u.id = m."userId"
    WHERE d."organizationId" = NEW."organizationId" AND d."userId" = NEW."assignedDriverUserId"
      AND d."isActive" AND d."isAvailable" AND m."isActive" AND u."isActive"
    FOR UPDATE OF d, m, u
  ) THEN
    RAISE EXCEPTION 'assigned delivery driver is unavailable' USING ERRCODE = '23514';
  END IF;
  IF NEW."assignedVehicleId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "delivery_vehicles" v
    WHERE v."organizationId" = NEW."organizationId" AND v.id = NEW."assignedVehicleId"
      AND v."isActive" AND v."isAvailable"
    FOR UPDATE OF v
  ) THEN
    RAISE EXCEPTION 'assigned delivery vehicle is unavailable' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER delivery_runs_assignment_resource_guard BEFORE INSERT OR UPDATE OF "assignedDriverUserId", "assignedVehicleId"
ON "delivery_runs" FOR EACH ROW EXECUTE FUNCTION guard_delivery_run_assignment_resources();
