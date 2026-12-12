# M9-03 Durable Notification Jobs

M9-03 runs the durable M9-02 PostgreSQL outbox. PostgreSQL remains the job
source of truth; Redis elects one scheduler instance for each short polling
cycle. Redis loss delays polling but does not lose an event or job state.

## Claim and recovery

- The scheduler polls every two seconds and holds a short Redis `SET NX PX`
  lease only while claiming a batch. Lease release compares the owner token, so
  an expired scheduler cannot release a newer scheduler's lease.
- Claims use a PostgreSQL transaction and `FOR UPDATE SKIP LOCKED`. Workers
  claim due `PENDING`/`RETRY` rows and expired `PROCESSING` leases, set a fresh
  claim token, increment attempts, and store a five-minute lease.
- An expired claim is recoverable after process restart. If the bounded attempt
  count is exhausted, the row transitions to `DEAD` with a safe failure code.
- Processing writes recipient projections and marks the event complete in one
  database transaction. A lost/stale claim cannot complete the row. Projection
  uniqueness makes repeated delivery idempotent.
- Failures store only `PROCESSING_FAILED`, clear the lease, and retry with
  bounded backoff. Error text and source payloads are not persisted or logged.

## Recipient resolution

The worker reads only active organization memberships and users, applies the
central permission mapping, and for farm events requires current farm
assignment or the role's centralized organization-wide farm permission.
Informational notifications honor category preferences; action-required
notifications remain enabled. Missing preferences default to enabled. Every
projection expires after 365 days. No business record, inventory, payment,
expense, invoice, or delivery state is mutated by processing.

`NOTIFICATION_WORKER_ENABLED=false` disables polling for maintenance. The
durable outbox remains available for restart recovery when it is re-enabled.
M9-04 will add authenticated inbox and preference operations; this ticket adds
no HTTP endpoint or external delivery channel.
