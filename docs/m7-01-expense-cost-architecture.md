# M7-01 Expense and Cost Management Architecture

## Status

**Architecture decisions recorded with owner approval on 2026-12-05.** The
inventory, equipment, shared-cost, and expense-payment choices below are approved
for M7 implementation. This document describes the merged M1-M6 baseline at
`c197026` and the M7 boundaries derived from it. No production invoice issuance
or sales depletion is enabled by this design.

## Existing boundaries

- An organization owns farms, suppliers, inventory items, and financial records.
  Organization identity and permissions come from the verified membership
  context. A submitted organization or farm ID is only a selector and is never
  proof of access.
- Farm-scoped records use `organizationId` plus `farmId`, with composite foreign
  keys to prevent cross-organization and cross-farm links. Farm access is
  independently checked by the existing authorization guards.
- M3 `InventoryMovement` is a signed, quantity-only ledger. `RECEIPT`, `ISSUE`,
  and `ADJUSTMENT` do not contain monetary unit cost or extended cost.
- M4 `FeedUsage` records quantity consumed and has a one-to-one link to its
  negative inventory `ISSUE`. It has no monetary valuation.
- M6 customer payments, invoice balances, and allocation/reversal history are
  customer-side records. Expense disbursements must not be modeled as customer
  payments, invoice allocations, or receivables.
- M6 financial persistence uses JMD `DECIMAL(34,2)` and exact decimal/integer
  arithmetic. M5 line rounding is half-up, but that sales pricing rule does not
  establish an expense rounding policy.

## Proposed domain boundaries

An Expense represents a supplier or internal cost observation for the farm
business. It is not an invoice, supplier payable, cash disbursement, inventory
movement, or accounting journal. It must not issue a customer invoice or mutate
sales/stock.

The eventual expense record should carry server-assigned organization and
recording membership IDs, a required category, a business/occurred-on date,
exact JMD amount, description/reference, optional organization-owned supplier,
farm attribution, lifecycle history, and source references where a supported
source type exists. `createdAt` is audit time, not a substitute for the
business date. Supplier and source references must be tenant constrained.

Categories should be organization scoped, with seeded defaults and
organization-created categories. Archive rather than delete a used category so
historical expense labels remain resolvable. Category names/IDs supplied by a
client must be verified under the active organization.

Expense lifecycle is `DRAFT -> POSTED -> VOIDED`. Posted history is immutable.
A correction appends a full reversal/void event and, when the corrected amount
or details must remain in the cost view, a replacement expense; it does not
overwrite or delete the original. A voided expense contributes zero active cost.
Each command needs an organization-scoped idempotency key and request
fingerprint. Drafts may be edited before posting; posted entries can only be
corrected through append-only events.

Expense payment status is separate from expense lifecycle and derives from
append-only expense payment events. Each event records one actual payment's
exact JMD amount, payment date, method/evidence reference, and recording actor;
an erroneous event is reversed by a linked append-only event. Derive
`UNPAID`, `PARTIALLY_PAID`, or `PAID` from the posted expense amount and net
active payment events. Reject active payment totals above the posted expense
amount. Do not accept a client-supplied status or reuse M6 customer `Payment`,
allocation, or receivables records.

## Cost attribution and source integrity

An expense is attributed either to one verified farm or left explicitly
`SHARED_UNALLOCATED` at organization level. **M7 shared costs remain
unallocated.** Do not duplicate a shared amount across farms or calculate a
farm split. Organization totals count each source expense once; farm reports
include direct farm costs only, and organization-level shared/unallocated costs
remain separately visible. Any future allocation policy requires separate
approval.

Use typed source relationships where a source is supported rather than an
unconstrained client-provided table/id pair. A source link must be
organization-consistent, and duplicate source recognition must be blocked or
reported. Uniqueness should be scoped to the source event, not just a text
reference. Free-text receipt numbers remain descriptive and are not globally
unique evidence.

## Approved cost-recognition policy

### Inventory purchase versus consumption

The current stock ledger records quantities only. It cannot produce a reliable
JMD inventory value, weighted-average cost, or consumption cost. Feed usage
therefore cannot be turned into a monetary expense by multiplying against an
invented or current price.

**Approved: inventory purchase cost is recognized as an expense at purchase.**
Do not recognize linked `FeedUsage` or inventory `ISSUE` as a second monetary
expense. Do not infer consumption cost from current item prices. This purchase-
timing view can include cost for stock still unused on the report date; it is
not a consumption-cost or stock-valuation report.

Where a purchase is linked to one or more `InventoryMovement` `RECEIPT` records,
retain those IDs as source references, while the supplier document/reference
identifies the purchase amount. Idempotency and source identity checks must
prevent replay or duplicate recognition of the same purchase. The source
reference itself is not an amount and does not turn M3 quantity movements into a
monetary ledger.

### Equipment treatment

**Approved: recognize an equipment purchase as an expense at purchase.** Retain
the supplier document, category, amount, and farm/shared attribution under the
same expense lifecycle. M7 has no fixed-asset register, capitalization threshold,
useful life, or depreciation policy; it records no depreciation and does not
split the purchase into future-period charges.

### Shared costs

Shared costs remain organization-level and unallocated. Do not invent an
allocation basis such as equal split, headcount, acreage, or revenue.

## Exact JMD arithmetic

Expense and payment-event amounts use canonical decimal strings, JMD only,
exactly two fractional digits, positive, and bounded per record to the existing
`DECIMAL(34,2)` capacity. Reject excess precision rather than silently round.
Perform comparisons and aggregation with Prisma/PostgreSQL Decimal or integer
cents; never JavaScript binary floating point. Keep aggregate totals exact as
decimal strings, since the sum of many valid rows can exceed one row's database
precision. No FX or tax calculation is implied. Corrections use reversal and
replacement history, not zero-value posted expense rows.

## Authorization and audit proposal

Reuse `AuthGuard`, centralized `RequirePermissions` metadata,
`AuthorizationGuard`, `FarmAccessGuard`, and verified organization/farm
contexts. Introduce specific expense/category permissions in the existing
permission catalog and explicit role mappings; do not compare role strings in
controllers/services. Every list, detail, aggregate, category lookup, source
lookup, and write is constrained by the verified organization. Farm-specific
records also require verified farm access. Cross-tenant IDs should resolve as
not found or denied under existing API conventions.

Persist actor membership, occurrence/business date, creation time, source
reference, idempotency receipt, and append-only lifecycle/correction history.
Never log payment evidence or sensitive free text. No supplier-bill, accounts
payable, cashbook, or accounting-journal behavior is implied by the M7 expense
module.

## Approval record

Record these decisions in the M7-02 contracts and persistence design:

| Topic                                                                                                                   | Decision | Approver/date     |
| ----------------------------------------------------------------------------------------------------------------------- | -------- | ----------------- |
| Inventory purchase recognition; no usage expense                                                                        | Approved | Owner, 2026-12-05 |
| Equipment purchase expense at purchase                                                                                  | Approved | Owner, 2026-12-05 |
| Shared costs remain organization-level/unallocated                                                                      | Approved | Owner, 2026-12-05 |
| Append-only corrections and payment events                                                                              | Approved | Owner, 2026-12-05 |
| Default categories: Feed, Livestock, Veterinary, Labour, Utilities, Transport, Equipment, Maintenance, Packaging, Other | Approved | Owner, 2026-12-06 |
| Category permissions: OWNER/ADMIN/MANAGER manage; STAFF read                                                            | Approved | Owner, 2026-12-06 |
| Expense permissions: OWNER/ADMIN/MANAGER read and manage; STAFF read only                                               | Approved | Owner, 2026-12-06 |
| JMD amount precision and per-record capacity                                                                            | Proposed | M7-02 contract    |
| Expense draft/post authority                                                                                            | Approved | Owner, 2026-12-06 |
| Feed usage and flock links are quantity/provenance only; recognized cost stays at farm purchase scope                   | Approved | Owner, 2026-12-06 |
