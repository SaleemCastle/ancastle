# M8-02 Shared Delivery Contracts

## Scope

Shared TypeScript types and strict Zod schemas for delivery run creation, order
stops, assignments, Jamaica-local schedules, exact quantities, status commands,
filters, and read responses. This ticket adds no API routes, persistence, or
delivery behavior.

Contracts live in `packages/types/src/delivery.ts` and
`packages/validation/src/delivery.ts`, exported through their package indexes.
Focused contract coverage is in `packages/validation/src/delivery.spec.ts`.

## Contract decisions

- A run selects one farm and contains one or more unique order stops. The
  `farmId` is only a selector; a consuming API must verify organization and
  current farm access server-side. Organization, actor, membership, role, and
  permission are absent from write payloads.
- Each stop is `DELIVERY` or `PICKUP`. Delivery requires a bounded destination
  address; pickup has no destination address. Both support bounded optional
  instructions.
- Schedules use an ISO calendar date plus `HH:mm` local wall time in the
  `America/Jamaica` zone. The zone is fixed by the shared contract, not supplied
  by a caller. A schedule is not a UTC instant; API/persistence code must
  interpret it with the IANA zone when it needs an instant. Audit timestamps
  remain UTC instants with an explicit offset.
- Quantities are canonical decimal strings using M5's exact Decimal(18,3)
  quantity limit. No numeric coercion or rounding is permitted. `EACH` accepts
  positive whole birds only. Service logic must still verify the unit against
  the referenced order line, source eligibility, remaining demand, and actual
  quantity received.
- Duplicate order lines in one stop and duplicate orders in one run are
  rejected. The service must additionally prevent allocations already assigned
  to other runs and prevent delivered quantities from exceeding planned
  quantities.
- Assignment payloads select driver/vehicle IDs and carry an expected run
  version. IDs do not establish organization membership, farm access, or
  assignment authority.
- Status commands carry an expected version and use the shared
  `idempotency-key` header schema. `COMPLETE` and `PARTIAL` include exact
  delivered quantities; `PARTIAL`, `FAIL`, and `CANCEL` require a reason.
  Current authorization, lifecycle transitions, retry eligibility, and the
  immutable command receipt remain service responsibilities.
- Responses use strict schemas and include run/stop versions or statuses,
  quantities, fulfilment-line references, and timestamps. A response schema
  validates shape, not ownership or authorization.
- Audit events identify their run and allow a null stop for run-level creation
  and assignment actions. Stop lifecycle events identify the affected stop.
  Rescheduling is represented as an immutable event while its command contract
  is added with the scheduling API.

## M8-01 boundary

These contracts model delivery schedules before customer handover. Dispatch
does not deplete inventory or flock counts. Only actual received quantities
may be sent through the existing M5 fulfilment operation. Unreceived remainder
can be scheduled on a later run. No invoice, payment, return, stock movement,
or expense is created by these contracts.

The M8-05 card was clarified to create schedules from confirmed order lines
with eligible remaining quantities. M5 fulfilment represents actual customer
handover, while delivery records the attempt before receipt. M8-05 must not
treat an already fulfilled quantity as awaiting customer delivery.
