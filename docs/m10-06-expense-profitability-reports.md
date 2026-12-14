# M10-06 Expense and Profitability Reports

`GET /organizations/:organizationId/reports/expenses` is a read-only report and requires `expense:read`. It returns organization-scoped posted costs by category and directly attributed farm, together with shared costs held separately. The source expense is counted once; shared costs do not appear in farm totals.

## Metric semantics

- Recognized cost includes current `POSTED` expenses by `occurredOn`, inclusive in Jamaica calendar date filters. Inventory and equipment are recognized at purchase, per approved M7 policy. Drafts and voided expenses are excluded.
- Recorded cash payments are net active append-only expense payment events. Dated events use `paymentDate` independently of expense `occurredOn`; missing-date payments are shown in an undated amount and are not assigned to a period. Payment cash is separate from expense cost.
- `asOfDate` filters expense occurrence/payment dates, but does not reconstruct lifecycle or payment state as of that historical date. Results therefore declare `HISTORICAL_PREFLIGHT_PENDING` and use current posted and non-reversed state.
- Flock dollar cost is unavailable: feed/flock provenance is quantity-only, and approved policy does not allocate purchase cost to usage. Profitability is unavailable because M10 reporting does not establish an approved farm revenue recognition basis that can be compared to purchase-timing expense cost.
- Values remain exact JMD decimal strings. Every query constrains organization ownership and the aggregates run in one PostgreSQL `RepeatableRead` transaction.

No expense, payment, invoice, inventory, or sales ledger is mutated. No depreciation, inventory valuation, feed consumption cost, shared-cost allocation, or accounting profit is inferred.
