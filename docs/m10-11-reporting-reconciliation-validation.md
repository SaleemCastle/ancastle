# M10-11 Reporting Reconciliation and Workflow Validation

## Scope and evidence

This card validates the read-only M10 report implementations against source
records and the existing metric dictionary in
[M10-01](./m10-01-reporting-architecture-and-kpi-definitions.md). It does not
change report policy, ledger state, invoice issuance, or sales depletion.

| Concern                                                         | Evidence                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Independent money reconciliation and duplicate-dimension joins  | `reporting-reconciliation.integration.spec.ts` independently reconciles sales-order lines and posted expense sources. The sales fixture includes a confirmed-then-cancelled order and a second-tenant order; the expense fixture includes farm/shared attribution, a draft, a void, and a reversed payment.                                                             |
| Tenant isolation and farm authorization                         | The same PostgreSQL fixture proves foreign-tenant order data is absent and that a manager cannot use an unassigned farm for the farm inventory report. Controller permission metadata is also covered by `farm-reports.controller.spec.ts`.                                                                                                                             |
| Inclusive Jamaica business-date boundaries and missing activity | The integration fixture filters the current Jamaica date, a preceding date, and an empty following date. It checks zero only where the queried source has no matching activity.                                                                                                                                                                                         |
| Export formula and size safety                                  | `report-csv-export.spec.ts` checks exact decimal text, formula-leading text, and the fixed record bound.                                                                                                                                                                                                                                                                |
| Real API, browser, and export workflow                          | `apps/web/e2e/reporting.browser.ts` creates confirmed orders in two tenants through the API, loads the authorized tenant's report in Playwright, reconciles the visible JMD amount, downloads CSV through the same-origin proxy, and verifies the foreign customer is absent. CI runs this as `test:e2e:reporting` against its disposable migrated PostgreSQL database. |
| Representative PostgreSQL plan                                  | The integration fixture executes `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for the organization-scoped order-event history scan used by sales reporting and asserts PostgreSQL returns a plan. The fixture is intentionally small: this proves the plan can be collected and the query is scoped, not production-scale latency or index selection.                      |

## Reconciliation fixture

The known source values are a confirmed JMD 20.00 line and a confirmed JMD
15.75 line for one customer. Therefore the independently expected confirmed
order count is one and order value is JMD 35.75. A separate JMD 990.00 order is
confirmed and then cancelled; it contributes one cancellation and no current
confirmed value. A JMD 1,998.00 order in another organization must contribute
nothing to the selected tenant's totals or dimensions. No fulfilment is posted,
so fulfilled value is explicitly JMD 0.00. The date filter uses the Jamaica
calendar date at execution time and does not depend on the machine's UTC date.

The independent expense values are a posted farm cost of JMD 100.25 and a
posted shared cost of JMD 20.10. The expected organization total is JMD 120.35,
with only JMD 100.25 in the farm dimension. A JMD 700.00 draft and a posted-then
voided JMD 300.00 source are excluded. A JMD 60.00 recorded payment is reversed
and a separate JMD 25.00 payment remains active; reported payment cash is JMD
25.00 and is not added to recognized cost.

## Metric definitions and limits

- Confirmed order count/value use the latest applicable commercial event
  snapshot. They describe confirmed commercial orders, not recognized revenue.
- Fulfilled value is a separate operational measure based on posted handover
  quantities and captured unit prices. It must not be added to order value.
- Finance keeps issued invoices, verified cash receipts, allocation balances,
  and reversals as separate source measures. Historical receivables are only
  claimed where lifecycle events are replayed through the stated cutoff.
- Expense cost is each currently posted expense once, grouped by occurrence
  date. Expense payments are a separate cash measure. Shared unallocated costs
  are never distributed to farm totals. Profitability and flock dollar cost
  remain unavailable under the approved policy.
- Delivery run and stop outcomes have separate denominators. Scheduled-date
  trends and occurrence-date costs are separate, and a linked run expense is
  the same source cost already present in the expense report.
- Inventory balances are derived from movement quantity. Missing movement
  history is unavailable, while a sourced net zero is out of stock. Inventory
  valuation is not inferred.
- Current-state source data is not a historical snapshot merely because a
  report accepts an `asOfDate`; each report's metadata and M10-01 definitions
  state whether event history is actually replayed.

The representative `EXPLAIN ANALYZE` fixture does not substitute for query
profiling against production-sized tenant data. No production data or query
statistics were available in this task. The existing compound indexes remain
the candidate access paths; production index effectiveness and workload
latency remain unverified.
