# M6-09 Customer Receivables and Statements

## Routes

- `/app/receivables` shows organization-wide outstanding and overdue balances and a searchable, paginated customer balance table. Its main navigation entry requires `receivable:read`.
- `/app/receivables/[customerId]` displays customer totals, unapplied verified funds, all five aging buckets, and paginated outstanding invoices. Customer and invoice detail pages link to this route.
- `/app/receivables/[customerId]/statement` shows a historical statement for an inclusive Jamaica date range and optional offset-aware cutoff. The customer detail and receivable pages link to this single statement route. Invoice references link to invoice detail when the user has `invoice:read`.

Pages use `ManagementPage`, the existing authenticated API client, and shared Zod contracts. `FinancialMetrics`, `AgingBreakdown`, `FinancialTable`, and `FinancialPagination` share layouts across the three views. Tables display labelled rows on narrow screens. Filters and pagination use the URL. The workspace selector returns to the organization dashboard with customer IDs and filters cleared.

## API and permissions

| View                          | API under `/organizations/:organizationId`     | Permission        |
| ----------------------------- | ---------------------------------------------- | ----------------- |
| Organization totals and aging | `GET /receivables/summary?asOfDate=YYYY-MM-DD` | `receivable:read` |
| Customer search and balances  | `GET /receivables/customers`                   | `receivable:read` |
| Customer aging and funds      | `GET /receivables/customers/:customerId`       | `receivable:read` |
| Outstanding invoices          | `GET /receivables/invoices`                    | `receivable:read` |
| Historical statement          | `GET /customers/:customerId/statements`        | `statement:read`  |

The UI gates reads and links against current organization permissions. The API checks the caller's active membership and scopes each request to that organization. The current OWNER, ADMIN and MANAGER roles receive both permissions. STAFF receives neither. Statement entries show dates, event types, invoice references, debits, credits and amounts from the statement contract.

## M6-09 approved scope extension

The summary response now includes organization-wide `aging` totals for `current`, `days1To30`, `days31To60`, `days61To90` and `over90`, plus `unappliedVerifiedCash`. The dashboard labels these as organization totals. The metrics are independent of customer search, outstanding-only filtering and pagination.

Summary aging uses issued invoices' stored due dates and the requested Jamaica calendar `asOfDate`. It uses active allocations after allocation reversals and excludes settled invoice balances from aging. The five buckets reconcile to organization outstanding and the four overdue buckets reconcile to total overdue. The summary's invoice balances and payment cash are read by one organization-scoped SQL statement in a repeatable-read transaction. All money remains PostgreSQL `NUMERIC` and crosses the API boundary as decimal strings, so aggregate values can exceed one invoice's `DECIMAL(34,2)` capacity.

Unapplied verified cash sums verified, non-reversed payment amounts less their allocation amounts net of allocation reversals. Pending and reversed payments are excluded. This cash remains separate from receivables and does not offset invoice balances.

`GET /receivables/customers` accepts `outstandingOnly=true`. It filters computed customer outstanding balances before pagination, composes with the existing search and date filters, retains deterministic name/ID ordering and returns a count from the same repeatable-read snapshot. The omitted or false query parameter preserves the full customer list, including customers who only hold unapplied cash.

The organization queries are set-based and tenant-scoped. Customer rows and their filtered count are produced by one SQL statement; its eligible-customer CTE is shared by count and page selection. The summary uses separate grouped allocation CTEs for invoice and payment balances, then calculates all requested totals together. Existing organization/date and organization/resource indexes cover invoice due dates, allocations, allocation reversals and payment lifecycle events. No schema or index change was justified. This was a query-shape and index review against the current schema; no production-sized database benchmark was available.

## Financial presentation

Receivables aging classifies current outstanding balances against the selected Jamaica calendar date using stored invoice due dates. The date changes the aging buckets and overdue totals, while the dashboard continues to reflect current invoice and allocation balances. Historical statements reconstruct balances from financial events through the effective cutoff. Customer overdue totals sum the four authoritative overdue buckets in integer cents. Statements use the API's opening balance, closing balance, unapplied cash, entry ordering and effective cutoff. The date range defaults to the first day of the current Jamaica month through today. Pagination carries the effective cutoff forward. Unapplied cash is shown separately from outstanding and statement balances.

Money crosses the wire as decimal strings. The existing JMD formatter groups integer digits with `BigInt` and retains both decimal digits. Its accepted range includes aggregates beyond the capacity of one `DECIMAL(34,2)` record.

## Verification

- The PostgreSQL receivables integration verifies all five aging boundaries, exact reconciliation against customer rows, overdue reconciliation, max-record and above-record aggregate amounts, allocation reversal treatment, verified/pending/reversed cash treatment, cash-only customers, empty-organization values, search plus outstanding filtering, filtered pagination metadata/order, cross-organization isolation, STAFF denial, inactive membership, and concurrent ledger writes.
- Shared validation tests: 14 files, 200 tests passed. Frontend tests: 20 files, 147 tests passed.
- Complete serial API regression: 48 files, 561 tests passed with `pnpm --filter @ancastle/api test -- --no-file-parallelism`.
- The initial local root test run hit concurrency-related database teardown timeouts. An earlier full rerun passed with 48 API files/561 tests, 14 validation files/200 tests and 20 frontend files/147 tests using two Vitest workers and a 15-second test timeout. The final review reproduced a fulfilment teardown timeout even though all 561 API test bodies passed. The existing hosted CI configuration still runs the full suites.
- Final real-API browser tests passed: receivables 3/3 and payments 3/3. Coverage includes dashboard aggregates, outstanding-only filtering, large-value formatting, Jamaica aging boundaries, pagination reset, historical statements, permission denial, organization switching, mobile overflow and retry. The six refreshed screenshots were reviewed on desktop and mobile. Large amounts now wrap between comma-separated digit groups.
- Format check, lint, typecheck, Prisma generation and validation, web build, root build and `git diff --check` passed. No Prisma schema changes were made; the existing schema drift integration passed within the API regression suite.
- The Playwright runner refreshes six screenshots in `docs/screenshots/`. To rerun it from `apps/web`, use `node e2e/run-poultry.mjs playwright.receivables.config.ts`. Set `ANCASTLE_E2E_INVOICE_ISSUANCE=1` and `ANCASTLE_E2E_SALES_FULFILMENT=1` only for this disposable-database runner's invoice fixtures.

## Screenshots

- [Receivables dashboard](screenshots/m6-09-dashboard.png)
- [Dashboard with outstanding-only filter](screenshots/m6-09-dashboard-outstanding-only.png)
- [Mobile receivables dashboard](screenshots/m6-09-dashboard-mobile.png)
- [Customer aging and outstanding invoices](screenshots/m6-09-customer.png)
- [Historical statement](screenshots/m6-09-statement.png)
- [Mobile statement](screenshots/m6-09-statement-mobile.png)

## Known limitations

- The invoice endpoint accepts one settlement status at a time. Select Unpaid or Partially settled to review each group of outstanding invoices.
- Historical cutoffs use backend event time. An end-of-day cutoff for a day still in progress can include newly written events through that cutoff on subsequent reads.
- Credit notes and CSV/PDF statement export are deferred. Production invoice issuance and sales depletion gates remain off.
