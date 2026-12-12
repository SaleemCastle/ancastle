# M9-02 Notification Contracts and Persistence

M9-02 adds shared contracts and tenant-safe persistence for the approved M9-01
architecture. It adds no HTTP endpoints or notification worker; those remain in
their dependency-ordered M9 tickets.

## Persistence

- `notification_outbox_events` is the durable event/job envelope. It stores
  organization and optional farm scope, approved event type and severity,
  source event reference, occurrence time, an organization-scoped
  deduplication key, availability/attempt state, and a lease claim token.
- `notifications` stores only recipient membership, source outbox reference,
  channel, read/archive state, creation time, and expiration. Event details
  remain normalized on the outbox row; user-facing text is rendered from the
  event type so arbitrary free text and source PII are not duplicated into the
  inbox projection.
- `notification_preferences` stores organization-membership/category
  overrides. A missing row means the approved enabled default. Later processing
  must keep action-required items enabled even when an informational category
  is muted.
- Composite foreign keys bind farm, membership, and outbox references to the
  same organization. Deactivation and farm-access revocation remain
  authorization checks at notification processing and read time.

## Constraints and indexes

- Outbox events are unique by organization and deduplication key, and by
  organization/source type/source event. Retries cannot capture the same source
  event twice.
- A recipient can receive only one in-app projection for an outbox event.
- Job state includes bounded attempts, a retry availability time, lease expiry,
  a claim token, completion time, and a safe failure code. Database checks keep
  attempts nonnegative and require a lease only while processing.
- Inbox indexes support recipient chronology, read/unread and archived filters,
  and expiry processing. Outbox indexes support due-job claims and scoped
  diagnostics.
- Notification expiration is explicitly stored by the writer using the
  approved 365-day interval; the database rejects expiration at or before row
  creation.

## Shared contracts

`packages/types` exports the approved event/category/severity/channel/job-state
catalog and notification, preference, trusted event-input, and job types.
`packages/validation` adds strict Zod schemas. Event contracts enforce source
type, organization/farm scope, category, and severity consistency. Notification
responses omit organization and recipient identifiers; job claim tokens are
never part of shared response types.

The event-input contract is for trusted server publishers only. Its tenant
fields do not establish request authorization. M9-03 will derive these fields
from authoritative domain mutations; no client endpoint accepts this envelope.

## Verification coverage

- Validation tests cover strict fields, event/source mappings, scope rules,
  severity/category consistency, default preferences, and job envelope shape.
- Isolated PostgreSQL integration coverage exercises migration installation,
  tenant/farm/membership foreign keys, source/deduplication uniqueness,
  recipient projection uniqueness, preference uniqueness/defaults, and inbox
  indexes.
