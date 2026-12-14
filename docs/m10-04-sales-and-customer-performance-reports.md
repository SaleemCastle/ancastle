# M10-04 Sales and Customer Performance Reports

## Endpoint and access

`GET /organizations/:organizationId/reports/sales` requires both `ORDER_READ`
and `FULFILMENT_READ`. It uses the existing organization authentication and
authorization guards. Order metrics are organization scoped. Fulfilment metrics
are limited to farms returned by the caller's authoritative farm access policy;
the response identifies this with `fulfilmentFarmScope: ACCESSIBLE_FARMS`.
No request field can grant access to an organization or farm.

## Metric semantics

- Confirmed orders and confirmed order value use the latest applicable
  `OrderEvent.commercialChanges.after` snapshot. An order counts only when its
  state in that snapshot is `CONFIRMED`. Confirmation-period filters use the
  `CONFIRMED` event timestamp; as-of filters replay the latest event snapshot
  through the inclusive Jamaica calendar date.
- Cancellations count distinct cancellation events. Period reports count
  events in the selected inclusive date range; current/as-of reports count
  cancellations through the selected state cutoff.
- Confirmed order value is the M5 commercial amount. It is not called revenue,
  invoice value, receivables, or cash received.
- Fulfilled quantity is the net of posted fulfilment lines and their
  compensating reversal lines. Fulfilled value multiplies net line quantity by
  the immutable confirmed order-line unit price and rounds each order line to
  JMD cents using PostgreSQL numeric half-up rounding. It is an operational
  fulfilment measure, not invoice revenue or cash received.
- Customer rows show confirmed order frequency/value and accessible-farm
  fulfilled value. Product rows retain the product's recorded unit and separate
  ordered quantity/value from fulfilled quantity/value. Different units are
  never added together.
- Invoices and payments are not joined into this report. A source is aggregated
  independently before dimensions are combined, avoiding duplicated order or
  fulfilment amounts.

All results use exact PostgreSQL `numeric` arithmetic in one `RepeatableRead`
transaction. Date-only filters use inclusive `America/Jamaica` business dates.
Both customer and product collections use the shared bounded page settings.
