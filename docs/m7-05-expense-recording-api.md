# M7-05 Expense recording and lifecycle API

## Scope

The API records organization-owned operating costs as drafts, posts them to the
cost view, and preserves corrections through immutable lifecycle and payment
events. It uses the Expense, ExpenseCategory, ExpenseCommandReceipt,
ExpenseLifecycleEvent, ExpensePaymentEvent, and ExpenseSourceReference records
introduced by M7-03. It does not create supplier payables, accounting journals,
inventory movements, customer payments, invoices, or sales depletion.

## Permissions and visibility

- OWNER, ADMIN, and MANAGER may read and manage expenses.
- STAFF may read expenses and has no expense write permission.
- All reads and writes use the verified organization membership. Farm expenses
  are visible only to members with access to that farm; shared unallocated
  expenses remain visible at organization scope.
- A supplied farm ID is resolved through the existing farm access service.
  Organization and actor IDs are server-derived. Category, supplier, and
  inventory receipt references must belong to the same organization.

## Endpoints

- `GET /organizations/:organizationId/expenses` lists accessible expenses with
  pagination, category/farm/attribution/status/payment-status/date/search
  filters, and deterministic sorting.
- `GET /organizations/:organizationId/expenses/:expenseId` returns an expense
  and its lifecycle, payment, and purchase receipt history.
- `POST /organizations/:organizationId/expenses` creates a draft with an
  organization-scoped idempotency key.
- `PATCH /organizations/:organizationId/expenses/:expenseId/draft` edits a
  draft. It cannot change a posted or voided expense.
- `POST /organizations/:organizationId/expenses/:expenseId/post` posts a draft
  and appends one POSTED event.
- `POST /organizations/:organizationId/expenses/:expenseId/void` voids a
  posted expense with a reason and appends one VOIDED event.
- `POST /organizations/:organizationId/expenses/:expenseId/payments` records an
  actual payment event on a posted expense.
- `POST /organizations/:organizationId/expenses/:expenseId/payment-events/:eventId/reverse`
  reverses one recorded payment event with a reason.

All mutation endpoints require a UUID `idempotency-key`; the key is bound to the
actor, operation, resource, and normalized request fingerprint. A duplicate
request replays the original expense response. Reusing a key for another
command conflicts.

## Lifecycle, money, and cost policy

- Expenses transition `DRAFT -> POSTED -> VOIDED`. Draft edits are allowed;
  posted detail is immutable. A correction voids the old record and creates a
  replacement when the corrected amount should remain in the cost view.
- Payment state is derived from append-only expense payment events. Payment
  events are allowed only for posted expenses and are capped at the posted
  amount. A reversal points to one original recorded event and cannot itself be
  reversed.
- Void requires all active payment events to be reversed first because payment
  events can only be reversed while their expense is posted. This keeps an
  expense from being voided while its separate cash history remains active.
- Amounts are exact positive JMD strings with two fractional digits. Totals and
  payment-state comparisons use PostgreSQL Decimal values or integer cents.
- Inventory and equipment purchase costs are recognized at purchase. Receipt
  references are evidence links only; consumption never adds a second expense.
  Shared costs have no farm ID and remain unallocated.
- Source receipt references are append-only. A referenced receipt must be a
  same-organization RECEIPT movement on the expense's farm; the expense amount
  remains independent because inventory movements have no monetary valuation.

## Validation

The integration suite covers idempotent create, exact JMD updates, posting,
partial and full payments, overpayment rejection, payment reversal, voiding,
category/supplier/farm/source tenant checks, inaccessible farm filtering,
shared expenses, STAFF read-only access, malformed IDs, missing keys, and
unauthenticated requests.
