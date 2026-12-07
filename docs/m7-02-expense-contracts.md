# M7-02 Expense Contracts

The shared contracts live in `@ancastle/types` and `@ancastle/validation`.
Their Zod objects are strict so unrecognized fields fail validation.

## Ownership and attribution

Requests do not accept `organizationId`, actor membership, lifecycle status,
payment status, or computed payment totals. Organization and actor ownership
come from server context. A farm ID is an access-checked selector for direct
farm attribution; shared costs use `SHARED_UNALLOCATED` with no farm ID.
Category, supplier, and inventory receipt IDs are references to resolve and
verify under that same organization. A source reference is currently typed as
an `INVENTORY_RECEIPT`; arbitrary table/id pairs are not supported.
Mutating commands use a UUID `idempotency-key` header; the server scopes the key
to the organization and binds it to a request fingerprint.

## Amounts and dates

Expense and payment command amounts are canonical positive decimal strings with
exactly two fractional digits, bounded by the existing `DECIMAL(34,2)` JMD
capacity. Validation does not coerce JSON numbers or round excess precision.
Expense and payment dates use ISO calendar dates. Currency is fixed to JMD on
expense responses and omitted from write requests.

## Category and expense commands

- Categories are organization-scoped resources. Create and update accept a
  trimmed name; archive takes an empty command and preserves historical labels.
- Expense creation produces a draft. Draft updates accept only expense fields
  and require at least one change.
- Posting takes an empty command. Voiding requires a reason. Posted expenses
  cannot be edited; a correction is represented by voiding the posted expense
  and recording a replacement expense when corrected cost should remain in the
  cost view.
- Payment recording creates an append-only event with amount, payment date,
  descriptive method, and optional evidence reference. Reversal requires a
  reason. No method catalog is imposed here; payment status and payment totals
  are server-derived from persisted events. Payment commands are valid only for
  posted expenses, and the server must reject active payment totals above the
  posted expense amount.
- OWNER, ADMIN, and MANAGER may create and edit drafts, post or void expenses,
  and record or reverse expense-payment events. STAFF may read expenses only.
- A posted expense with active payment events cannot be voided until every
  active payment event has been reversed. Reversal events remain visible in the
  expense history; they do not remove the original record.
- Inventory receipt source references can be added only while an expense is a
  draft, are append-only, and require the same accessible farm as the expense.
  Once a receipt is linked, farm attribution cannot be changed.

## Filters and responses

Category and expense lists use the shared pagination contract. Expense filters
include category, farm/shared attribution, lifecycle and payment status, date
range, bounded search, and supported sort fields. A farm filter cannot be
combined with shared-unallocated attribution.

Expense response types include status, derived payment status, lifecycle
events, and payment events. They do not expose computed paid or outstanding
totals. API handlers must still verify all referenced records and authorization;
Zod validation does not establish ownership or enforce persisted-state rules
such as preventing overpayment.

## Contract exports

- Types: `ExpenseCategory`, `Expense`, `ExpenseAttribution`,
  `ExpenseSourceReference`, lifecycle and payment event types, and paginated
  response types.
- Validation: category create/update/archive/query schemas; expense
  create/draft-update/post/void/payment-record/payment-reversal/query schemas;
  and strict response schemas.

## Authorization and voiding constraints

The approved role matrix is OWNER/ADMIN/MANAGER read and manage, with STAFF
read-only. Payment events can only be reversed while their expense is POSTED;
therefore all active payment events must be reversed before the posted expense
can be voided.
