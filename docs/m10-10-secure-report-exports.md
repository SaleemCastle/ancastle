# M10-10 Secure Report CSV Exports

## Routes and access

Each existing report has a sibling read-only endpoint at `<report-route>/export.csv`. Farm reports use the same verified organization/farm context and source permissions as their JSON report. Organization sales and finance use their existing permission sets. Expense totals are organization-wide, so both the JSON report and CSV export require `expense:read` plus `farm:access-all`, matching the M10-09 workspace guard.

The reporting workspace exposes a Download CSV link only after the selected report is available. Downloads pass through a same-origin Next.js route: it resolves the organization and farm from the current server-verified membership context, forwards only report filters and pagination, and keeps bearer tokens server-side.

## CSV format and limits

The CSV has one header row. Every data row repeats `report_type`, generation time, `America/Jamaica`, date mode, period/as-of dates, farm ID, currency, section, and record ID. Remaining columns flatten report fields with dot-separated names. JMD and quantity strings are emitted unchanged; missing values are empty cells. Page and date behavior follow the underlying JSON report: inventory/flock/sales/finance use the selected page where their API paginates, while expense/delivery include the filtered breakdowns returned by those APIs.

Exports fail with HTTP 413 when they exceed 1,000 records or 2,000,000 UTF-8 bytes. This prevents silent truncation. Formula-leading text is prefixed with an apostrophe after checking past leading whitespace/control characters. Valid signed decimal strings are left intact, so negative exact values remain unchanged. All cells are quoted and embedded quotes are doubled.

Downloads use `text/csv; charset=utf-8`, static report filenames, `Cache-Control: no-store`, and `X-Content-Type-Options: nosniff`. PDF and scheduled exports remain out of scope.
