# M8-05 Delivery scheduling and assignment

Delivery runs are farm-scoped plans built from confirmed organization orders.
Creating a run reserves its requested order-line quantities; it does not create
an M5 fulfilment, inventory movement, invoice, or payment. Actual fulfilment
and stock depletion remain customer-handover operations in M5.

## API

All routes are under
`/api/organizations/:organizationId/farms/:farmId/delivery-runs`.

- `GET /` lists runs in the authorized farm with pagination and optional status,
  method, driver, and local-date filters.
- `POST /` creates a planned run with one or more delivery or pickup stops.
- `GET /:runId` reads a run and its stops.
- `GET /:runId/events` reads the paginated immutable audit history.
- `PUT /:runId/assignment` assigns an active, available directory driver and an
  optional active, available vehicle.
- `DELETE /:runId/assignment?expectedVersion=N` unassigns a planned or ready run.
- `POST /:runId/reschedule` changes a planned or ready run’s date.
- `POST /:runId/cancel` cancels a planned or ready run and its active stops.

Every mutation uses an `Idempotency-Key` UUID. Mutations also require the
current run version where applicable. OWNER, ADMIN, and MANAGER can manage
runs; STAFF can read them. Organization membership and farm access are
rechecked inside the transaction.

## Quantity and resource safety

Before scheduling, the service locks each source order in stable ID order,
then checks that it is confirmed, its customer is active, and each requested
line remains active with the same inventory unit. Decimal quantities are
compared without floating point against ordered quantity less net posted M5
fulfilment and active delivery reservations. PostgreSQL reservation triggers
repeat the guard and serialize with M5 posting and order amendments.

Assignments are unique per organization, resource, and Jamaica local schedule
date while a run is planned, ready, or in transit. Partial unique indexes
protect this rule from concurrent assignment or reschedule requests. Run and
stop changes append versioned events and immutable command receipts. Cancelling
a run retains its history and releases its active quantity reservations.

Date-only scheduling treats a driver or vehicle as unavailable for a second
active run on the same date. The system does not estimate overlapping hours,
travel time, routes, vehicle capacity, or location.

The OpenAPI contract is in `postman/specs/delivery-directory.yaml`; its local
Postman collection is in `postman/collections/Delivery Scheduling`.

## M8-06 execution

An assigned run moves from planned to ready, then dispatch moves it to
in-transit. Readiness and dispatch are logistics events only: neither creates
fulfilment nor changes inventory. Each stop outcome records exact delivered
quantities and immutable history. At customer handover, delivered quantities
are posted through the M5 fulfilment transaction in the same database
transaction as the delivery event and fulfilment references. Repeated commands
with the same idempotency key replay without a second posting.

A partial outcome posts only the quantities actually received and releases the
undelivered reservation. A failed attempt records its reason and releases the
reservation without fulfilment or stock movement. Remaining confirmed demand
can be scheduled in a new run for retry. Returns use the M6 return workflow;
delivery execution does not reverse inventory, create invoices, or mutate
payments.
