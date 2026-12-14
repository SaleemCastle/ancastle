# M10-03 Inventory and Flock Performance Reports

## Endpoints and access

- `GET /organizations/:organizationId/farms/:farmId/reports/inventory` requires `INVENTORY_READ`.
- `GET /organizations/:organizationId/farms/:farmId/reports/flocks` requires `FLOCK_READ`.

Both routes use the existing authentication, organization authorization, farm access guard, and verified request contexts. The farm path selects scope; it does not grant access. Inventory queries and source aggregation constrain both `organizationId` and `farmId`. Flock results reuse the existing farm-scoped flock query and its repeatable-read ledger calculation.

## Inventory semantics

Current on-hand quantities are the exact sum of signed `InventoryMovement` rows for the organization, farm, and inventory item. Quantities remain grouped by item and recorded unit; they are not valued as money. Each row includes the exact signed movement quantity totals by `RECEIPT`, `ISSUE`, and `ADJUSTMENT`, movement count, low-stock state from the configured threshold, and issue quantity over the rolling previous 30 days.

If an item has no movement history, the report returns `stockOnHand: null`, `stockAvailability: UNAVAILABLE`, and `stockReason: MISSING_SOURCE_DATA`. A known zero requires source movement history whose exact net sum is zero. Low-stock summaries do not classify unavailable stock as zero or include it as out of stock. The report is a single `RepeatableRead` snapshot.

## Flock semantics

Flock performance reuses the existing flock metric implementation: live birds equal starting birds less effective mortality and fulfilled sales; mortality percentage uses the existing exact calculation; feed usage remains separated by inventory item and unit. The optional `ageAndMaturityAsOfDate` is a Jamaica calendar date for age and maturity only. Mortality, fulfilment, and feed figures remain current cumulative ledger totals. Report metadata therefore remains `CURRENT_STATE` with no historical `asOfDate`. Results share the existing paginated, repeatable-read flock query.

The report does not claim historical stock or flock balances and does not introduce inventory valuation, cost recognition, or financial metrics.
