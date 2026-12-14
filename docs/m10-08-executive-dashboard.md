# M10-08 Executive dashboard

The dashboard composes existing read-only reporting endpoints. It does not add
persisted aggregates, a second financial balance, an API route, or an accounting
policy. Organization and farm identifiers come from the freshly verified
application context; each report request is made only when the membership has
every permission required by that endpoint.

## Sections and semantics

- Orders show confirmed order count/value and fulfilled value separately. Order
  value is not revenue.
- Finance shows issued invoice value and verified receipts for the selected
  period, plus outstanding and overdue receivables as of the period end. These
  measures remain distinct.
- Expenses show farm-attributed posted costs, shared unallocated costs, and
  recorded expense payments in separate cards. No sum mixes costs and payments.
- Inventory and flock KPIs use current farm snapshots. Inventory is quantity
  and threshold status only; no valuation is inferred. Flock values are not
  presented as historical snapshots.
- Delivery shows run-level counts, timestamp-supported on-time performance,
  and run/completion trends by scheduled Jamaica calendar date. Run and stop
  denominators stay separate.
- Monetary flow cards show the exact change from the preceding equal-length
  period when both periods are available; this is a comparison, not a forecast.

## Filters, access, and availability

The date filter defaults to the latest 30 inclusive dates in
`America/Jamaica`. It uses the shared 366-day date-range validation. A farm must
be selected from the verified accessible farm list before farm-scoped inventory,
flock, or delivery requests are sent. Organization reports are requested only
when their complete source permission set is present. The organization-wide
expense aggregate also requires the `farm:access-all` permission, so users
restricted to assigned farms do not receive hidden-farm totals. A failed report
is shown as unavailable within its own section; it does not suppress other
permitted sections.

JMD values stay decimal strings and are formatted with integer arithmetic.
Missing, malformed, or unsupported values display as unavailable rather than
as zero. Detail links point to existing source screens, which continue to
enforce their own authorization.
