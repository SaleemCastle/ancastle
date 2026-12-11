# M8-09 Delivery execution and history UI

Delivery staff can open the farm-scoped run list and use **My assigned deliveries** to filter runs assigned to their authenticated user. Run details present stops and exact remaining quantities in a mobile-friendly layout.

For ready or in-transit stops, staff can record complete, partial, or failed handover outcomes. Partial and failed outcomes require a reason. Complete and partial outcomes record the recipient's acknowledgement state. Poultry lines require an active farm flock selection; the API remains authoritative for source eligibility and available quantity.

Every outcome uses the shared delivery contract, authenticated farm context, expected run version, and idempotency key. The M8 API appends delivery events and posts M5 fulfilment for quantities actually handed over. A failed stop posts no fulfilment. The UI does not implement offline synchronization or live tracking.

Run history shows append-only state changes, reasons, and acknowledgement details. No history is edited or deleted by these controls.
