# M10-01 Reporting Architecture and KPI Definitions

## Status and scope

This document records the M10 reporting baseline from the merged M1–M9
implementation and prior approved finance and cost decisions. It defines the
sources and semantics for read-only reporting work in M10-02 through M10-10.
It adds no accounting policy, financial mutation, schema, or production gate
activation.

M7 already approved inventory and equipment purchase costs as expenses at
purchase and shared costs as unallocated. M6-FOLLOWUP remains separate and is
required before financial release. No report may imply that invoice issuance,
sales depletion, or any other production finance gate has been enabled.

## Existing reporting surfaces

There is no shared reporting module or business KPI dashboard yet. Existing
surfaces are operational and must remain the source of truth:

- The workspace dashboard shows accessible-farm and permission counts. These
  are access/workspace facts, not production or financial KPIs.
- Inventory stock is computed from signed `InventoryMovement` quantities
  scoped to organization, farm, and item. It has no monetary valuation.
- Flock metrics read mortality, fulfilled-bird, and feed-usage ledgers. The
  existing flock metric is current cumulative ledger state; its explicit
  `ageAndMaturityAsOfDate` controls age/maturity only, not a historical ledger
  cutoff.
- Expense cost summary reads current `POSTED` expenses, groups by
  `occurredOn`, category, farm, and attribution, and returns exact JMD strings.
  It already keeps `SHARED_UNALLOCATED` separate.
- Receivables summary reads issued invoices and active allocations/reversals
  with exact JMD arithmetic. Its `asOfDate` ages the current outstanding
  balances; it does not reconstruct what those balances were at a past
  timestamp.
- Delivery operations use `DeliveryRun`, stops, fulfilment references,
  `DeliveryEvent`, and linked posted farm expenses. Expense links reference
  the original amount rather than copying it.

## Metric dictionary

| Metric                         | Authoritative source and definition                                                                                                                                                                                                                                                                                                   | Date/cutoff and dimensions                                                                                                                                                                                                                                                                                  | Availability and cautions                                                                                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accessible farms               | Farms returned in verified application context for the active organization and membership.                                                                                                                                                                                                                                            | Current access snapshot.                                                                                                                                                                                                                                                                                    | Workspace metric only; do not treat as total farms if access is restricted.                                                                                                                                                        |
| Stock on hand                  | Sum signed `InventoryMovement.quantity` by organization, farm, and inventory item.                                                                                                                                                                                                                                                    | Current balance. Movement date may support history only after ledger completeness is established. Dimensions: farm, item, unit.                                                                                                                                                                             | Quantity only. Do not multiply by current price, infer inventory value, or combine different units. A missing/incomplete opening ledger is unavailable, not zero.                                                                  |
| Low-stock items                | Current stock-on-hand compared with each item's configured threshold.                                                                                                                                                                                                                                                                 | Current snapshot; farm and item.                                                                                                                                                                                                                                                                            | Threshold alert state is operational and is not historical stock valuation.                                                                                                                                                        |
| Feed usage                     | Net `FeedUsage` quantities, including linked reversals, by flock, item, and unit.                                                                                                                                                                                                                                                     | Current cumulative value unless an explicit historical event cutoff is implemented.                                                                                                                                                                                                                         | Quantity only. Do not recognize a second expense at consumption; M7 recognizes inventory purchase cost at purchase. Do not sum unlike units.                                                                                       |
| Flock population and mortality | Starting birds less effective mortality and fulfilled-bird depletion, using the existing flock metric/history rules. Mortality percentage is effective mortality divided by starting birds, expressed as a percentage.                                                                                                                | Current cumulative ledger state. Age and expected-maturity state use an explicit Jamaica calendar date.                                                                                                                                                                                                     | Not a historical flock snapshot unless each source ledger is evaluated at the same cutoff. Show missing expected maturity separately from zero days.                                                                               |
| Confirmed order volume/value   | `OrderEvent.CONFIRMED` snapshots, counted once per organization/order; use captured order line quantities and the captured total/line amounts calculated under M5 half-up two-decimal rules. Keep counts and ordered quantities separate from completed fulfilments and invoices. Label value **confirmed order value**, not revenue. | Confirmation event `createdAt`; organization, customer, product, and unit, with farm only when an authoritative farm link exists. Historical cutoffs use the latest order event snapshot at or before the cutoff.                                                                                           | Apply later amendments and cancellations from their lifecycle events; do not read a mutable current order as its historical value. Do not multiply orders by fulfilments or invoice lines in a way that duplicates a source order. |
| Fulfilled quantity             | Committed posting fulfilment lines, excluding reversed postings, grouped by product/unit and farm.                                                                                                                                                                                                                                    | Handover/fulfilment business date when recorded.                                                                                                                                                                                                                                                            | Not interchangeable with ordered quantity, invoice quantity, or cash received. Keep unlike units separate.                                                                                                                         |
| Invoiced amount                | Gross amount from `ISSUED` invoices only. This is an operational invoice measure, not an accounting revenue-recognition assertion.                                                                                                                                                                                                    | Invoice `issuedAt`; current issued-invoice state. Historical cutoff requires replaying issue/void lifecycle as of the cutoff.                                                                                                                                                                               | Invoice issuance remains gated off in production under existing policy. No invoice is created for reporting. No tax treatment or accrual policy is inferred.                                                                       |
| Verified receipts              | Amount from payments with a `VERIFIED` lifecycle event and no `REVERSED` event. Report separately from allocations.                                                                                                                                                                                                                   | Use the payment's supplied `transactionDate` for a business-date period only when present. Keep missing-transaction-date receipts in an explicitly undated bucket; never silently substitute `recordedAt`. For an as-of timestamp, the verification/reversal events must also have occurred by that cutoff. | Exact JMD. Do not count pending or reversed payments as cash received. A verified receipt is not automatically allocated to an invoice.                                                                                            |
| Receivables                    | Current outstanding per issued invoice = gross invoice amount less unreversed allocations. Aging buckets compare due date with an explicit Jamaica calendar `asOfDate`; current/unapplied verified cash remains separate.                                                                                                             | Existing summary is a current-balance snapshot aged to `asOfDate`, not a historical balance reconstruction.                                                                                                                                                                                                 | Exact JMD. Historical balances require cutoff-aware invoice, payment, allocation, and reversal replay. Disclose M6-FOLLOWUP integrity risks; do not claim financial release readiness.                                             |
| Posted expense cost            | Sum each currently `POSTED` expense once by approved business date `occurredOn`. Inventory and equipment purchases are recognized at purchase, consistent with approved M7 policy.                                                                                                                                                    | Current posted state; inclusive Jamaica calendar date filters; category and direct farm attribution.                                                                                                                                                                                                        | Exact JMD. Exclude drafts and voided expenses. This is purchase-timing cost, not inventory consumption cost, depreciation, or supplier payable.                                                                                    |
| Shared/unallocated cost        | Posted expense with `SHARED_UNALLOCATED` attribution, counted once at organization scope.                                                                                                                                                                                                                                             | Same expense business date and current posted-state limitations.                                                                                                                                                                                                                                            | Keep separate from farm-attributed cost. Never distribute across farms or duplicate it in farm totals.                                                                                                                             |
| Recorded expense payments      | Net append-only expense payment events after their linked reversals, separate from posted expense cost.                                                                                                                                                                                                                               | Payment date when supplied; distinguish from expense `occurredOn`. For a cutoff, include only payment/reversal events known by that cutoff.                                                                                                                                                                 | Exact JMD. Label as recorded payments; do not claim bank reconciliation or supplier-payable accounting.                                                                                                                            |
| Delivery outcomes              | Delivery runs and stop outcomes, with event history for transitions. Define run-level and stop-level denominators separately before showing rates.                                                                                                                                                                                    | Scheduled date for scheduling trends; event timestamps for transitions. Convert timestamp date labels to Jamaica local calendar dates.                                                                                                                                                                      | Do not count stops as runs, duplicate orders across runs, or label performance “on time” without a supported actual completion timestamp and explicit denominator.                                                                 |
| Delivery run costs             | Distinct linked, currently posted, farm-attributed expenses for the run; sum the original expense amount once.                                                                                                                                                                                                                        | Expense `occurredOn` and run/farm.                                                                                                                                                                                                                                                                          | Same expense may appear in an expense report and a delivery drilldown; never add both copies into a combined expense total. Shared costs and customer delivery fees are excluded.                                                  |
| Profit / margin                | Not defined for M10 v1.                                                                                                                                                                                                                                                                                                               | None.                                                                                                                                                                                                                                                                                                       | **Unavailable**, not zero. Do not subtract expenses from order value, receipts, or invoices and label the result profit. A complete approved revenue/cost basis and M6-FOLLOWUP are prerequisites.                                 |

## Dates, currency, and arithmetic

- API date filters and date-only labels use `YYYY-MM-DD` in
  `America/Jamaica`. From/to bounds are inclusive business calendar dates.
  Timestamp sources are converted to the Jamaica date for display and grouping;
  do not reinterpret a date-only database value as UTC midnight in the UI.
- A business-period report and an as-of report are different. A period groups
  events by their business date. An as-of report reconstructs state at a cutoff.
  Never advertise a current-state aggregate aged against a past date as a
  historical snapshot.
- Monetary values are JMD decimal strings with exactly two fractional digits.
  Aggregate and compare using PostgreSQL/Prisma Decimal or integer cents; never
  JavaScript binary floating point. Do not add FX or tax assumptions.
- Quantity metrics retain their recorded unit and precision. Missing source
  coverage, missing dates, unsupported historical state, and disabled source
  workflows are explicit unavailable/unknown states. A zero means the source
  was queried and complete for that scope and contained no qualifying value.

## Authorization and query architecture

- Derive organization, membership, role, permissions, and accessible farms from
  verified server-side context. Payload IDs are selectors, never authority.
- Every query is tenant constrained. Farm-scoped rows require the same
  organization and an authorized farm. An organization-wide aggregate must
  exclude inaccessible farm rows for restricted users; never expose a hidden
  farm's value through an aggregate. Shared unallocated costs remain an
  organization-scoped expense measure and use the existing expense permission.
- Reuse each source module's centralized permission. A combined report requires
  every underlying source permission or returns only explicitly authorized
  sections; it must not infer broader access from another module's permission.
- Keep reports read-only. For a response combining multiple source queries,
  use one `RepeatableRead` transaction so totals and drilldown rows share one
  database snapshot. Do not persist a second copy of balances or cache tenant
  aggregates without an approved invalidation and isolation design.
- Bound date ranges and result sizes in M10-02 contracts. Return metric label,
  value, unit/currency, date basis, cutoff semantics, and availability so the
  UI cannot present an ambiguous number.

## Decisions and deferred questions

This dictionary carries forward approved M7 purchase-cost and
shared-unallocated rules and uses existing source lifecycle states. It does not
approve a new accounting policy. M10-05 and M10-06 must keep invoice value,
verified receipts, receivables, posted expenses, and recorded expense payments
as distinct measures. Profitability, inventory valuation, depreciation, shared
cost allocation, tax accounting, historical opening balances, and any
alternative revenue-recognition basis remain unavailable until separately
approved and supported by authoritative records. M6-FOLLOWUP remains a
separate release prerequisite.
