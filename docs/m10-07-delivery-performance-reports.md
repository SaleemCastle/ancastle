# M10-07 Delivery Performance Reports

`GET /organizations/:organizationId/farms/:farmId/reports/delivery` requires both `delivery-directory:read` and `expense:read`. The existing organization and farm guards verify tenant membership and access to the farm path. All delivery and expense queries scope organization and farm in SQL and run in one `RepeatableRead` transaction.

## Outcome metrics

- Run counts and trends use one row per `DeliveryRun`, grouped by its scheduled Jamaica calendar date. Terminal runs are completed, partially completed, failed, or cancelled. A cancelled/failed attempt is counted once as a run and does not count as a customer handover.
- Stop counts use `DeliveryStop` independently from run counts. The report does not count order IDs, lines, fulfilment references, or events as additional runs/stops.
- On-time rate is completed stops with a `COMPLETE` event timestamp at or before that stop's current scheduled date/time, divided by completed stops with a `COMPLETE` event timestamp. Date and time are interpreted in `America/Jamaica`. If no eligible completed stops exist, the rate is unavailable rather than zero. Partial and failed stops are excluded from this denominator.
- Results use current delivery state. `asOfDate` filters scheduled dates, but does not replay lifecycle state or reschedule history; metadata and `HISTORICAL_PREFLIGHT_PENDING` make that limitation explicit.

## Cost metrics

- Only currently posted, farm-attributed expenses linked to a run are included. Each M7 expense is included once from its original amount; shared/unallocated expenses remain outside farm/run totals.
- Costs are filtered and grouped by expense `occurredOn`, independently of the run's scheduled date, and exposed by occurrence date and linked run. This preserves the M8 single-expense recognition policy without copying or allocating amounts.
- Cost values are exact JMD decimal strings, aggregated in PostgreSQL numeric. No delivery fee, payment, inventory depletion, invoice, or accounting entry is created.

