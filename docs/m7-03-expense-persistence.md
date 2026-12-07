# M7-03 Expense persistence and audit history

## Stored records

- `ExpenseCategory` is organization-owned; categories are archived through `isActive` and cannot be deleted.
- `Expense` stores a positive JMD amount as PostgreSQL `numeric(34,2)`, its occurrence date, organization/farm attribution, category, optional supplier and recorder membership. Composite foreign keys enforce tenant ownership.
- A farm expense must reference a farm in the same organization. A `SHARED_UNALLOCATED` expense has no farm. Shared costs remain outside farm cost totals until a future approved allocation policy exists.
- `ExpenseLifecycleEvent` records posting and voiding. `ExpensePaymentEvent` records receipts and linked reversals. Both histories are append-only; balances and payment state are derived from events.
- `ExpenseSourceReference` can point to an inventory receipt only, and each receipt movement can be recognized by at most one expense. Inventory issue/consumption events do not create another expense.
- `ExpenseFeedUsageProvenance` can explicitly associate a receipt already linked to a posted expense with an original same-farm/item feed usage and flock. It stores no monetary amount, is append-only, and does not split receipt value or expense totals.
- `ExpenseCommandReceipt` stores organization-wide idempotency keys, request fingerprints, actor memberships and replay targets.

## Lifecycle and recognition

Expenses begin as drafts. Draft details can be edited. Posting is a separate state transition with a matching lifecycle event. Posted details cannot be changed; voiding requires a reason and a second lifecycle event. A correction is represented by voiding the old expense and creating a replacement, preserving both records. A voided expense cannot be edited or posted again.

Payments can be recorded only against posted expenses. The database serializes payment writes and rejects cumulative active payment events above the expense amount. A reversal references one original recorded payment and cannot itself be reversed. No payment balance or payment status is persisted.

Inventory and equipment purchase costs are recognized at purchase under M7-01. Inventory consumption does not recognize the cost a second time. Equipment depreciation is outside this persistence ticket. Production invoice issuance and sales depletion remain off.

The migration adds constraints and triggers without rewriting existing finance records. It is forward-only and applies to the existing migration chain.
