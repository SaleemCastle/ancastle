# M9-05 Inventory and Restocking Alerts

Low stock is evaluated per organization item and farm balance. Current stock
continues to derive exclusively from the immutable inventory movement ledger;
no alert or suggestion writes inventory, purchasing, or finance records.

An action-required in-app notification is captured in the same transaction as
the movement that takes a farm/item position from above its configured
threshold to at or below it. Further movements in the same low-stock episode
do not create notices. A receipt that restores stock above the threshold
resolves the episode; a later crossing creates a new notice. Notification
fanout uses the existing inventory-read permission, farm access checks and
membership preferences.

The farm inventory response includes `usageLast30Days` and
`suggestedRestockQuantity`. Usage is the exact sum of negative `ISSUE`
movements in the last 30 days for that farm and item. The suggestion is
`max(0, threshold + usageLast30Days - stockOnHand)`; it uses the configured
threshold as the retained buffer and one 30-day usage horizon. Values remain
decimal strings at the inventory precision. A missing threshold returns a
null suggestion. This is informational only and never creates a purchase
order.

The current inventory model has no expiry date or batch-level expiry source,
so expiry alerts are omitted until such source data exists. Existing stock
status calculation and all finance/depletion gates are unchanged.
