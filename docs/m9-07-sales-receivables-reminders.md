# M9-07 Sales and receivables reminders

Sales and receivables reminders use the durable PostgreSQL notification outbox
and remain informational. They do not alter order, delivery, invoice, payment,
or inventory state. The scheduler uses a Redis lease; outbox uniqueness and
recipient projection uniqueness provide durable deduplication across retries.

## Approved schedule policy

- Upcoming order reminders use the scheduled date on a planned or ready M8
  delivery run. Only confirmed orders with a planned or ready stop qualify.
  Send one reminder at or after 09:00 `America/Jamaica` on the calendar date
  before delivery. Recover that occurrence until 09:00 the next local date;
  discard it after the 24-hour window.
- An issued invoice with a positive outstanding balance receives a due-date
  reminder at or after 09:00 Jamaica on its due date. Recover it through 09:00
  the following local date.
- If the invoice remains outstanding, send one overdue reminder at or after
  09:00 Jamaica on the first calendar date after the due date. Recover it
  through 09:00 the next local date. Do not repeat overdue reminders daily.
- Invoice balance eligibility uses exact JMD cents: gross amount less
  unreversed payment allocations. Reversed allocations count as zero, matching
  the existing invoice balance operation. A paid invoice does not receive a
  reminder.
- Outbox rows store source references and occurrence keys, not a copy of the
  balance or payment evidence. This avoids displaying a stale balance in a
  delayed notification; authorized consumers can read the current invoice and
  balance from existing APIs.

## Scope and authorization

Order and invoice reminders are organization-scoped (`farmId = null`) and use
the existing `order:read` and `invoice:read` permission mappings. Active
organization membership and user checks, notification preferences, and the
durable inbox fanout are resolved by the existing notification processor.
Queries include active organization and farm ownership predicates and only use
source record IDs loaded from those records.

M9-07 owns the scheduled order reminder. M9-08 covers overdue scheduled
deliveries and failed or partial delivery outcomes, avoiding a duplicate
upcoming-delivery reminder. The scheduler keeps no user-defined or recurring
reminder rules.

## Idempotency and recovery

Outbox occurrence uniqueness is scoped by organization, reminder source type,
source record, and Jamaica local occurrence date. Existing lifecycle events
retain their one-event-per-source uniqueness through the `SOURCE_EVENT` default.
The deduplication key includes the reminder rule and occurrence date. A scan
may safely retry, and a rescheduled order can produce a reminder for its new
local occurrence without replaying the previous one.
