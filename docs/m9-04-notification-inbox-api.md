# M9-04 Notification Inbox API

The notification inbox is scoped to the active organization membership verified
by `AuthorizationGuard`. Every notification query also constrains the
recipient membership, organization, expiry, and archive state. Responses expose
the minimal source type and ID needed for navigation; they do not include
business-record payloads or tenant and membership identifiers.

Farm notifications remain visible only when the source event's permission is
still granted and the farm is active and assigned to the membership. Roles with
`FARM_ACCESS_ALL` can see events for active farms. Organization notifications
are filtered by the current role's source permission. These checks run on inbox
lists, unread counts, and read-state changes.

## Endpoints

- `GET /organizations/{organizationId}/notifications` returns a paginated
  inbox. `unreadOnly` and `category` are optional filters.
- `GET /organizations/{organizationId}/notifications/unread-count` returns the
  unread count for accessible, unarchived, unexpired notifications.
- `POST /organizations/{organizationId}/notifications/{notificationId}/read`
  and `/unread` set one accessible notification's read state. Repeating the
  same transition is idempotent.
- `POST /organizations/{organizationId}/notifications/read` marks every
  currently accessible unread notification as read and returns the number of
  rows changed by that call.
- `GET /organizations/{organizationId}/notification-preferences` returns every
  category for the current membership. A missing database row means in-app
  notifications are enabled and has `updatedAt: null`.
- `PATCH /organizations/{organizationId}/notification-preferences/{category}`
  saves the current membership's `inAppEnabled` setting for that category.

All endpoints require an active organization membership with
`organization:read`. Preference writes are self-service and only address the
membership established by server-side authorization. The established M9
policy keeps action-required notifications enabled regardless of informational
in-app preferences.
