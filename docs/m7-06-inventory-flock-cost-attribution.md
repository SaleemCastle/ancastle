# M7-06 Inventory and flock cost provenance

## Approved cost boundary

Inventory purchase cost is recognized once in the posted expense at purchase,
at its existing farm or shared-unallocated scope and exact JMD amount. Feed
usage and flock records do not create another expense and receive no JMD cost
allocation. Shared expenses remain unallocated.

M3 inventory movements contain quantities but no receipt valuation, and M4
feed usage records consumed quantities by flock without identifying which
receipt supplied them. This ticket does not add FIFO, weighted-average cost,
batch valuation, or another method for assigning receipt dollars to consumed
feed. Flock dollar costing is deferred.

## Provenance links

An authorized expense manager can append a provenance link from an inventory
receipt already referenced by a posted farm expense to an original feed usage
record. Both records must be in the same organization, farm, and inventory
item. The API does not infer or allocate quantities between multiple receipts
or usage events; the link records an explicit association only.

The link response includes the feed usage quantity, unit, flock, occurrence
time, and reversal indicator. It deliberately contains no amount or currency.
Reversed usage remains visible as historical provenance. Provenance links are
append-only and read access follows the expense farm's existing assignment
rules.

The expense's source receipt and exact JMD amount remain unchanged. Linking
provenance does not update inventory, feed usage, payment, expense lifecycle,
or cost totals. No invoices or sales depletion are activated.

## API

- `GET /organizations/:organizationId/expenses/:expenseId/feed-usage-provenance`
  lists the paginated quantity-only links for an accessible expense.
- `POST /organizations/:organizationId/expenses/:expenseId/feed-usage-provenance`
  appends a receipt/usage association. It requires an expense management
  permission and an organization-scoped idempotency key.

The POST accepts `inventoryMovementId` for a receipt already linked to the
expense and `feedUsageId` for an original usage in the same farm and item. The
link requires a posted expense. Duplicate receipt/usage pairs are rejected.

## Verification coverage

Focused API and persistence tests cover exact expense amount preservation,
quantity-only response fields, same-farm/item enforcement, tenant isolation,
permission checks, idempotent replay, duplicate links, reversal visibility,
and append-only database enforcement.
