# M8-08 Delivery planning and dispatch UI

The Deliveries workspace is scoped to the farm selected in the authenticated application context. Run listings and details use the M8 delivery APIs; the server verifies organization membership, farm access, and permissions for each request. Request payload IDs are treated as selectors and do not authorize access.

Users with `delivery-directory:read` can filter and inspect runs, stops, quantities, and append-only run history. Users with `delivery-directory:manage` and `order:read` can search confirmed orders, compose a run with multiple stops, select delivery or customer pickup per stop, set Jamaica-local times, and assign an available organization driver and optional vehicle. They can also reschedule or cancel eligible runs, mark a run ready, and remove assignments. `delivery:execute` controls dispatch.

The composer displays each order line's confirmed remaining quantity as a starting value. Run creation is authoritative: the API locks and checks order quantity, existing fulfilments, reservations, farm ownership, and order/customer lifecycle before accepting a run. A conflict requires the operator to refresh the order and revise the schedule. Delivery scheduling does not post fulfilment or deplete stock; M8-06 records actual customer handover and the corresponding M5 fulfilment.

Every mutation sends an idempotency key and expected run version. The API persists the state transition and immutable event. The interface does not implement offline synchronization, GPS, route optimization, invoice issuance, or payment operations.
