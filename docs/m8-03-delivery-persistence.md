# M8-03 Delivery Persistence

## Scope

The forward-only Prisma migration stores delivery runs, stops, exact planned
and received quantities, M5 fulfilment references, immutable lifecycle events,
and idempotent command receipts. It adds no delivery HTTP endpoints and does
not create inventory movements, flock depletions, invoices, payments, or
expenses.

## Ownership and source constraints

- Runs, stops, quantities, events, references, and receipts carry both
  `organizationId` and `farmId`; composite foreign keys bind them to the
  organization-owned farm and same-scope run.
- Stops reference organization-owned orders. Stop lines reference the exact
  order line in that order. Only confirmed orders and active order lines can
  receive reservations.
- A delivery reference joins one stop line to one M5 fulfilment and fulfilment
  line with matching organization, farm, order, order line, and exact quantity.
  A fulfilment line can be referenced by at most one delivery stop line.
- Driver assignment references an active organization membership. The M8-05
  service must still check current permissions and farm access for each
  operation. Vehicle assignment stays unavailable until M8-04 adds its
  tenant-owned directory and foreign key.

## Exact reservation and fulfilment boundary

Order-line and fulfilment quantities retain M5 `Decimal(18,3)` precision. The
database serializes delivery reservations and M5 fulfilment writes on the
order row, rejects reservations beyond net remaining demand, and rejects a
direct fulfilment that consumes quantities reserved for an active delivery.
`EACH` quantities must be whole numbers. A stop line's delivered quantity must
equal the sum of immutable references to M5 posting lines at transaction
commit. M5 remains the only path that creates physical stock or flock ledger
entries.

For a customer handover transaction, M8-05 must reduce the active reservation
before creating the M5 posting, then add the delivery-to-fulfilment reference
and commit the delivered quantity in the same transaction. If any step fails,
the transaction must roll back. A reversed M5 posting remains visible in
history; subsequent delivery eligibility uses M5's net fulfilment quantity.

## Lifecycle, local schedule, and replay history

Run dates are PostgreSQL `DATE` values; stop times are validated `HH:mm`
Jamaica-local wall-clock values. A run starts at version one in `PLANNED` and
each committed version has immutable event history. A single command may append
one run event and stop events for multiple stops at that run version. Events
store before/after JSON snapshots; run-level actions have no stop id, while
stop-level actions identify the affected stop. Event actors must be active
members of the owning organization when recorded.

Successful idempotent command receipts are append-only, keyed uniquely by
organization and idempotency key, and tied to the operation, run version, and matching event.
The request hash uses lowercase SHA-256 hex and a positive hash version.

## Migration verification

The migration is additive: it creates new delivery enums, tables, indexes,
foreign keys, checks, and guards. `delivery-persistence.integration.spec.ts`
applies the complete chain in isolated PostgreSQL and verifies table creation,
cross-tenant rejection, immutable events, command receipts, local schedule
validation, exact reservations, and quantity bounds. Fresh and upgrade
migration execution remains part of hosted CI.
