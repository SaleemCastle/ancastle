# M9-08 delivery and operational reminders

Delivery reminders use the existing durable notification outbox and scheduler.
All delivery dates are interpreted as calendar dates in `America/Jamaica`.

- A delivery run with a scheduled date before the current Jamaica date and a
  status of `PLANNED`, `READY`, or `IN_TRANSIT` receives one overdue reminder
  after 09:00 Jamaica time. Completed, partially completed, failed, and
  cancelled runs are not treated as overdue. The outbox key includes the run
  and scheduled date, so rescheduling creates a distinct occurrence while
  retries and repeated scans do not create duplicates.
- A partial or failed stop outcome publishes an action-required notification
  in the same transaction as its immutable delivery event. The delivery event
  ID is the source reference, preserving separate attempts and making command
  replays idempotent. Existing delivery permissions, farm assignments, and
  notification preferences control recipients.
- Notifications never dispatch, reschedule, fulfil, or change inventory or
  financial records. Notification payloads contain only source references;
  authorized users can open the existing delivery history for details.

Focused coverage checks the Jamaica-local overdue scan, outbox deduplication,
event authorization policy, shared contract scope, and transactional publication
for a failed delivery outcome.
