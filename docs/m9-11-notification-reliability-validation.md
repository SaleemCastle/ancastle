# M9-11 Notification Reliability Validation

## Coverage map

The M9 notification workflow is validated across PostgreSQL persistence, worker
behavior, recipient projection, and the authenticated inbox API:

- `notification-outbox-recovery.integration.spec.ts` starts with a PostgreSQL
  outbox row whose processing lease expired while a prior process was down. It
  runs the worker, verifies a fresh attempt completes the event, and verifies a
  stale claim token cannot create a second recipient projection.
- `notification-event-processor.integration.spec.ts` verifies duplicate
  processing is idempotent and recipient fan-out is limited to active
  authorized memberships with farm access and category preference enforcement.
- `notification-outbox-worker.spec.ts` covers scheduler lease contention,
  PostgreSQL skip-locked claims, safe retry state, Jamaica calendar scheduling,
  invoice balance reminders, and overdue delivery reminders.
- `notifications.integration.spec.ts` exercises the real Nest API with
  isolated PostgreSQL, including list/read/unread flows, preference persistence,
  authentication, malformed requests, membership deactivation, and
  organization/farm recipient isolation.

## Recovery and operating limits

PostgreSQL is the durable source of outbox state. A process restart does not
discard pending work. Once a processing lease expires, a worker can reclaim the
row with a new claim token, subject to the bounded attempt policy. Recipient
projections and completion are committed transactionally; unique constraints
and claim checks make replay safe. Jobs that exhaust attempts are dead-lettered
with a safe failure code for operational inspection.

Redis elects a scheduler for each polling cycle and schedules reconciliation.
If Redis is unavailable, notification work is delayed until polling resumes;
the outbox rows remain in PostgreSQL. Set
`NOTIFICATION_WORKER_ENABLED=false` to pause polling during maintenance.
Reminder dates use Jamaica calendar dates. Scheduled-order reminders use
confirmed orders on eligible delivery runs; fulfillment remains at customer
handover.

Notifications are informational. Processing never changes inventory, financial,
invoice, order, or delivery state. M9-10's external adapter registry remains
empty by default, so this validation does not send email, SMS, or WhatsApp.
