# M9-01 Notification and Automation Architecture

**Status: approved architecture; requester approval recorded 2026-12-12.**

## Purpose

Define the architecture for M9 notifications and scheduled automation before adding
delivery code. Notifications are informational and must not post inventory,
fulfilments, invoices, payments, expenses, or delivery commands.

## Existing foundations and gaps

- Organization membership and farm access are already authoritative and
  permission based. Notification access must reuse those checks.
- M1-M8 have durable domain history for orders, delivery, expenses, payments,
  invoices, mortality, and feed usage. Those records remain the source of truth.
- The API has PostgreSQL and Redis, but no notification module, durable job
  queue, scheduler, or general event bus today. Redis alone is not a durable
  record of an event or delivery.
- Delivery calendar dates and times already use `America/Jamaica`; financial
  business dates use the same IANA zone.

## Recommended v1 architecture

### Event capture and delivery

1. A domain mutation writes its source history and a minimal notification
   outbox event in the same PostgreSQL transaction. Rollback means neither is
   visible to notification processing.
2. A bounded worker claims available outbox rows, resolves eligible recipients,
   applies preferences, and writes one in-app notification per recipient. The
   outbox and notification rows remain durable in PostgreSQL; Redis may wake a
   worker but is not the source of truth.
3. Unique keys deduplicate source event capture and recipient fanout. A retry
   may repeat work, but it cannot create another inbox item for the same event,
   recipient, and channel.
4. Processing is eventual and at least once. Do not promise exactly-once worker
   execution. Failed rows retry with bounded backoff, then enter a visible
   terminal failure state for operator inspection.
5. Store only an event type, tenant/farm scope, source reference, occurrence
   time, severity, and template parameters. Do not copy customer contact data,
   payment evidence, credentials, free-text reasons, or full domain payloads.
   The detail link must re-check current authorization when opened.

### Tenant and recipient rules

- Every event has an `organizationId`; `farmId` is required for farm-scoped
  events and null only for organization-scoped events.
- Organization events may target active memberships in that organization.
  Farm events target active memberships that currently have access to that
  farm and permission to read the event's underlying resource.
- Resolve membership and farm access at delivery time and re-check both when
  listing or opening notifications. Never use request-supplied tenant IDs as
  proof of access. Role labels alone do not grant access.
- Preferences are per organization membership and notification category. A
  preference must not widen authorization. Membership deactivation stops new
  deliveries and hides existing tenant content from that membership.

### Approved v1 event catalog

Only durable, meaningful lifecycle facts should produce events. Avoid routine
create/amend noise and avoid thresholds that do not exist in the product.

| Category | Event                                                          | Scope                                                  | Default severity                                         | Eligible reader                            |
| -------- | -------------------------------------------------------------- | ------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------ |
| Orders   | confirmed, cancelled                                           | organization                                           | action required                                          | membership with `order:read`               |
| Delivery | dispatched, completed, partial, failed, cancelled, rescheduled | farm                                                   | informational, except partial/failed are action required | farm access plus `delivery-directory:read` |
| Invoices | issued                                                         | organization                                           | informational                                            | membership with `invoice:read`             |
| Payments | verified, reversed                                             | organization                                           | informational, reversed is action required               | membership with `payment:read`             |
| Expenses | posted, voided, payment recorded/reversed                      | farm when attributed to a farm, otherwise organization | informational, void/reversal is action required          | membership with `expense:read`             |
| Poultry  | mortality recorded                                             | farm                                                   | informational                                            | farm access plus `flock:read`              |

Do not include low-stock alerts until an explicit threshold model exists. Do
not notify on every feed-usage or inventory movement in v1; these are high
volume operational records without an approved alert policy. Do not include
authentication/security alerts in this domain notification stream.

Severity describes attention, not permission or automated action. An
`ACTION_REQUIRED` item is still informational and cannot change business
state.

### Preferences and defaults

- Keep preferences per membership and category, initially for in-app delivery.
- Approved default: enabled for the catalog below; users can mute
  informational categories. Action-required notifications remain enabled in
  v1. No per-event or farm-level preference matrix until usage demonstrates a
  need.
- M9 v1 sends in-app notifications only. Define an adapter boundary without
  connecting email, SMS, push, or webhook providers. Enabling any provider
  needs a separate approved ticket covering consent, secrets, privacy, retries,
  and provider-specific delivery guarantees.

### Scheduled automation and Jamaica calendar semantics

- Keep scheduled rules separate from event notifications. A rule may create an
  informational reminder only; any action that mutates stock, finance, or
  delivery needs a separate explicitly approved command and authorization
  path.
- Store instants in UTC and calendar rules as local date/time plus the IANA
  zone `America/Jamaica`. Use IANA time-zone conversion, not a hard-coded UTC
  offset. This preserves intended local time if Jamaica changes its rules.
- For downtime, run a missed occurrence once within a bounded recovery window;
  deduplicate by rule ID, target record, and local occurrence date. Do not
  silently replay every missed occurrence.
- Start with manually initiated reminders and event-triggered notices. Recurring
  rules, user-defined schedules, and reminder lead times need explicit product
  policy before implementation.

### Retention and guarantees

- Preserve existing domain events under their current retention. Notification
  rows are a projection and must never replace or delete business history.
- Approved inbox retention: 365 days from notification creation, then delete or
  archive only the notification projection. Preserve source/domain history
  under its existing retention policy. Outbox delivery metadata may be
  compacted after successful processing; retain enough identifiers and
  timestamps for operational troubleshooting.
- In-app delivery is durable and eventually visible after the source
  transaction commits. It may be delayed during worker/database outages.
- No external delivery guarantee is in scope. A future provider adapter must
  state whether it offers at-least-once attempts and how duplicate external
  messages are handled.

## Decision record

The requester approved the recommended event catalog, recipient rules,
preferences/defaults, channel boundary, Jamaica calendar semantics, bounded
catch-up behavior, and 365-day notification projection retention on 2026-12-12.
Future tickets may implement the outbox, in-app inbox, preferences, and worker
in dependency order. No schema, API, or delivery code is included in M9-01.
