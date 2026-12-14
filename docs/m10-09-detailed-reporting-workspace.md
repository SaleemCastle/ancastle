# M10-09 Detailed Reporting Workspace

The `/app/reports` workspace reuses the verified M10 performance-report APIs. Its navigation only exposes reports for which the current organization membership has the source read permissions. Farm reports are loaded only with the farm selected by the existing server-verified application context. The organization expense aggregate is shown only to users with `farm:access-all`, because that report includes costs from every farm.

## Report semantics

- Inventory and flock population/feed/mortality are current ledger views. The flock date filter applies only to age and expected maturity. Inventory valuation and historical stock snapshots are unavailable and are not inferred.
- Sales compares confirmed order and fulfilled values over equal-length Jamaica calendar periods. These values are not presented as revenue.
- Finance uses issued invoices and verified payment events, and preserves the API's stated verification-time cash basis and integrity status.
- Expenses recognize posted expense occurrence-date costs. Farm-attributed and shared unallocated costs remain separate. Recorded payments are shown separately and are not added to recognized costs.
- Delivery trends use scheduled Jamaica calendar dates. Linked posted delivery-run costs are also part of the expense report; those report views must not be added together.

JMD values remain exact decimal strings through the UI and comparison/chart scaling uses integer cents. Counts remain integer strings. Current-state reports do not imply historical comparisons. API responses are parsed using shared validation schemas; unavailable source reports render an explicit status rather than fabricated zero values.
