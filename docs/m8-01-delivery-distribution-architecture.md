# M8-01 Delivery and Distribution Architecture

## Status

**Approved by owner on 2026-12-07.** This ADR extends the merged M1-M7
architecture. It does not enable production delivery operations, invoice
issuance, payments, or new stock-depletion paths.

## Existing boundaries

- Organization and farm scope come from verified M1 membership and farm-access
  context. Resource IDs supplied by a caller select resources; they never prove
  access.
- M5 Fulfilment is the authoritative record of actual quantities handed over.
  It already performs stock/flock depletion through existing ledgers, is
  idempotent, and has append-only correction rules. Delivery must invoke or
  reference those operations, never implement a second depletion path.
- M5 permits `fulfilment:post` to STAFF with verified farm access. Its reversal
  is restricted to posting errors and is not a customer return.
- M6 owns invoices, payments, customer returns (including physical acceptance),
  and financial credits/refunds. Delivery does not issue invoices or collect
  payments. A completed handover remains fulfilled if the customer cancels or
  has not paid.
- M7 records a cost once against one farm or as organization-level
  `SHARED_UNALLOCATED`. Shared cost allocation has no approved distribution
  formula. An expense is not a supplier payable, payment, or stock movement.

## Proposed decisions for M8

### Delivery and pickup lifecycle

Model a Delivery as an operational plan and append-only event history scoped to
one organization, one farm, one order, and (when dispatched) one driver/member.
An organization-level order may have separate deliveries from different farms,
consistent with M5 fulfilment boundaries. Delivery methods are `DELIVERY` and
`PICKUP`; pickup uses the same scheduled/ready/completed history without route
or GPS concepts.

Proposed lifecycle: `PLANNED -> READY -> IN_TRANSIT -> COMPLETED`, with terminal
`PARTIALLY_COMPLETED`, `FAILED`, and `CANCELLED` outcomes where applicable.
Every transition is an idempotent command that appends actor, timestamp, reason,
and immutable before/after state. Invalid transitions fail without a partial
write. Cancellation is allowed before physical handover only. A completed or
partially completed delivery is corrected through append-only events; history
is never overwritten.

### Quantities, fulfilment, and custody

Plan positive exact decimal quantities per order line using the existing M5
unit/precision rules. A command cannot plan more than verified remaining order
demand for the selected farm's eligible sources. At handover to the customer,
record only quantities actually received, and create/reference the corresponding
M5 Fulfilment using its existing atomic command and stock-depletion behavior.
The delivery layer must not write InventoryMovement, flock depletion, invoice,
or payment records directly. Replays return the original delivery/fulfilment
receipt without a second physical or financial effect.

Before customer handover, the farm retains custody. Dispatch is a logistics
state, not fulfilment and not a stock movement. Failed delivery records actual
outcome and reason but creates no fulfilment for quantities not received.
Partial success records the received quantity through M5 Fulfilment and leaves
the remainder explicitly undelivered for a later delivery attempt or
cancellation. Pickup completion is the same actual-customer-handover boundary.

### Returns and failed handovers

Failed or cancelled attempts are not returns. M8 may record failed-attempt
reason and undelivered quantity, but cannot accept physical customer returns,
assess returned stock, reverse an actual handover, issue a credit, or refund
payment. Those actions remain in the M6 return/correction workflow. M5
Fulfilment reversal remains limited to an attested posting error where no actual
handover occurred.

### Driver and staff authorization

Extend M1's centralized permission catalog and guards; never compare role
strings or trust a submitted user/farm/organization ID. Proposed permissions:

| Permission                                               | OWNER / ADMIN | MANAGER | STAFF                                |
| -------------------------------------------------------- | ------------- | ------- | ------------------------------------ |
| `delivery:read`                                          | Yes           | Yes     | Yes, subject to farm access          |
| `delivery:manage` (plan, assign, cancel before handover) | Yes           | Yes     | No                                   |
| `delivery:execute` (record assigned dispatch/outcome)    | Yes           | Yes     | Yes, for self-assigned delivery only |

All farm-scoped reads/writes require current farm access. Assignment must be an
active organization member with access to the selected farm; a driver cannot
change assignment or act on another member's delivery. Delivery execution does
not grant fulfilment reversal or M6 return permissions. Existing M5
`fulfilment:post` remains the authority for the actual handover command.

### Delivery fees and expense attribution

Proposed M8 decision: no customer delivery fee is assessed or collected in this
milestone. A fee would be a customer commercial amount requiring an approved
M6 invoice-line and pricing policy; a delivery record cannot mutate order
totals, issue invoices, or treat a fee as a payment.

Actual delivery/fuel/carrier costs continue to be recorded once through the M7
Expense lifecycle. Attribute the cost to the delivering farm when directly
identifiable; otherwise retain it as `SHARED_UNALLOCATED` at organization
scope. Do not allocate it across deliveries/farms, auto-create an expense from
a delivery, or duplicate an existing expense. If a later M8 card adds a typed
delivery source reference, it must reference the M7 expense and preserve its
single-recognition behavior.

## Implementation constraints

- Every delivery, order, fulfillment, farm, driver, and expense reference must
  be tenant-consistent and farm-consistent in queries and database relations.
- Quantity comparisons and aggregates use exact Decimal/integer arithmetic;
  never JavaScript floating point.
- Delivery command keys are organization-scoped, fingerprinted, and retained
  with their immutable receipts; authorization and farm access are rechecked on
  replay.
- Delivery events and fulfilment receipts are append-only and auditable.
- No live GPS, route optimization, external messaging, payment gateway,
  production invoice issuance, or sales-depletion gate is enabled by this ADR.
- M6-FOLLOWUP remains separate and is not a delivery dependency.

## Approval record

| Decision                                                                                                              | Status                  | Approver/date     |
| --------------------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------- |
| Actual customer handover is the fulfilment and stock-depletion boundary; dispatch alone has no physical ledger effect | Approved                | Owner, 2026-12-07 |
| Delivery/pickup lifecycle, partial success, failed attempt, and cancellation rules above                              | Approved                | Owner, 2026-12-07 |
| Returns stay in M6; M5 reversal remains posting-error-only                                                            | Existing M5/M6 boundary | M5/M6             |
| Driver permission matrix and self-assignment execution restriction above                                              | Approved                | Owner, 2026-12-07 |
| No customer delivery fee in M8                                                                                        | Approved                | Owner, 2026-12-07 |
| Delivery costs use one M7 Expense, direct farm or shared-unallocated; no auto-post/allocation                         | Approved                | Owner, 2026-12-07 |
