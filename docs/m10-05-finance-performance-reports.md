# M10-05 Finance Performance Reports

`GET /organizations/:organizationId/reports/finance` is a read-only organization report. It requires `invoice:read`, `payment:read`, and `receivable:read`; organization context is resolved by the existing authorization guard.

## Date and amount semantics

- `fromDate` and `toDate` select an inclusive calendar period in `America/Jamaica` (maximum 366 days). They cannot be combined with `asOfDate`.
- Issued invoice count and invoiced revenue use invoices whose `issuedAt` falls inside the selected period. With no period, invoices issued through the current Jamaica date or selected `asOfDate` are cumulative.
- Verified receipts use the `VERIFIED` payment lifecycle event timestamp. Reversals are reported separately using the `REVERSED` event timestamp. Period net cash movement is verified receipts minus reversals during that period; it does not relabel invoiced revenue as cash.
- Receivables, unapplied verified cash, and aging are closing balances at `toDate`, `asOfDate`, or the current Jamaica date. They use invoices issued by the closing date and verified payments/allocations active by that cutoff. Later allocation or reversal events do not alter earlier cutoffs.
- All monetary values are exact decimal strings in JMD with two fractional digits. Aggregates are computed in PostgreSQL `numeric` and are not converted to JavaScript floating-point values.
- Aging uses invoice due dates and five buckets: current (including not-yet-due invoices), 1–30, 31–60, 61–90, and over 90 days. Outstanding is floored at zero per invoice for aging; anomalies where allocations exceed invoice gross are exposed separately as over-allocated amount/count.
- Customer labels use the current organization-owned customer record. Amounts and counts are calculated separately before joining dimensions, preventing duplicate invoice/payment joins.

## Integrity boundary

The response declares `integrityStatus: HISTORICAL_PREFLIGHT_PENDING`. Historical financial integrity preflight and remediation remain outside this reporting card and must be completed under M6-FOLLOWUP before financial release. The report does not mutate ledgers, repair history, issue invoices, or alter payment/stock gates. Over-allocated invoice totals are surfaced as an exception measure; results are operational reporting, not an audited statement.

All report queries run in one PostgreSQL `RepeatableRead` transaction. Organization ownership is included in every tenant-owned source query. Customer rows are paginated independently from organization totals.
