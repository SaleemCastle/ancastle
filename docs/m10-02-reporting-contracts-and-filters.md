# M10-02 Shared Reporting Contracts and Filters

Reporting filters are strict, organization-scoped selectors. The server derives
organization, membership, role, and farm authorization from the verified
request context; `farmId` is only a selector and never grants access.

## Date filters

- A period uses both `fromDate` and `toDate`, inclusive in the
  `America/Jamaica` calendar. The interval is limited to 366 calendar days.
- `asOfDate` is a separate mode and cannot be combined with a period.
- Omitting all dates requests the current-state view. Date ranges, as-of values,
  and current-state values are not interchangeable.
- Unsupported historical reconstruction is represented as unavailable by the
  metric response, never as a zero.

## Dimensions and pagination

The common schema provides report time grains of day, week, and month, and
dimensions used by the M10 report families. Each endpoint must further restrict
these shared dimensions to the dimensions it can calculate from its authoritative
source. Duplicate dimensions and unknown query fields are rejected.

Pagination follows the existing shared query contract: page defaults to 1,
page size defaults to 20, and page size is bounded at 100. Server responses use
the existing numeric collection metadata shape.

## Metric and response semantics

A metric carries a stable key, user-facing label, unit, date basis, availability,
value, and reason. JMD values are decimal strings with exactly two fractional
digits; counts are whole-number decimal strings; quantities carry their specific
inventory unit or bird unit. No value is converted through a JavaScript
floating-point number.

- `AVAILABLE` requires a value and no reason. A value of `0.00` or `0` is a
  known zero when source coverage is complete.
- `PARTIAL` carries a known value plus a machine-readable limitation reason.
- `UNAVAILABLE` carries a null value and a machine-readable reason.

Report metadata includes generation time, Jamaica timezone, selected date mode,
period or as-of date, selected farm, grouping fields, and a consistent-snapshot
assertion. Single-resource and paginated collection envelopes retain the
repository's `data` and `meta` conventions.

## OpenAPI boundary

M10-02 defines reusable shared query and response contracts but does not add an
HTTP route. The report endpoint paths, permissions, status codes, and exact
per-report dimensions are left to M10-03 onward, where each route is
implemented. Their OpenAPI specs and generated Postman collections must be
written from those concrete endpoints; this ticket does not guess paths or
authorization behavior.
