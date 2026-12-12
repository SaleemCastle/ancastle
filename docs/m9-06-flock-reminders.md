# M9-06 Flock reminders

Flock reminders are informational in-app notifications. They do not change flock,
inventory, finance, or delivery state. The existing outbox performs durable,
deduplicated fanout and resolves current farm access and `flock:read` permission
when processing each event.

## Approved policy

- Expected maturity: one reminder on the expected maturity calendar date at or
  after 09:00 in `America/Jamaica`. A missed reminder is recovered only on that
  24-hour recovery window after the scheduled time. No advance reminders are sent.
- Mortality: an optional per-flock threshold from greater than 0 through 100
  percentage points of starting birds. Null disables it. A threshold breach
  creates one reminder for the configured threshold; changing the threshold
  creates a new deduplication key. Mortality is derived from original events
  that have not been reversed; history is not mutated.
- Feed inactivity: an optional per-flock interval from 1 through 365 days.
  Null disables it. The anchor is the most recent unreversed feed-use calendar
  date, or placement date when no feed use has been recorded. One reminder is
  created per anchor/interval lapse; a new feed-use record starts a new lapse.

The worker checks at most once per minute across instances using a Redis lease.
PostgreSQL outbox deduplication remains authoritative if the lease expires or
work is retried. Calendar comparisons use the IANA Jamaica timezone and
date-only arithmetic. Notification delivery remains eventual and preference
defaults follow the existing poultry category policy.

Flock create and update accept `mortalityAlertThresholdPercent` (JSON number or
null on update) and `feedInactivityReminderDays` (integer or null on update).
The flock response returns the mortality percentage as a decimal string and
the feed interval as an integer; both are null when disabled.
