# M9-09 notification center UI

The application header reads the current organization's unread count through the
authenticated server API wrapper. The inbox supports category and unread-only
filters, pagination, per-notification read/unread actions, and mark-all-read.
Preference forms update the current membership's in-app choice for each
notification category; server defaults remain enabled and action-required alerts
continue to follow the API's required delivery policy.

Source links are built from the validated event type and source UUID. Links use
fixed application paths, carry the active organization, and add the source farm
only for farm-scoped records. Event IDs that are not resource IDs link to the
relevant list rather than being treated as a resource ID. All data and actions
use server-side authenticated API calls, and each request resolves the active
organization again so switching workspaces cannot retain stale notification
state.

