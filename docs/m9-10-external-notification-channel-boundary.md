# M9-10 External Notification Channel Boundary

The API exposes a provider-neutral adapter port for email, SMS, and WhatsApp.
No provider adapter is registered, so external delivery remains disabled.
In-app notification processing and its preferences are unchanged.

## Consent and recipient policy

- External delivery is opt-in for each recipient, notification category, and
  channel. A
  missing or mismatched consent suppresses delivery; an explicit opt-out always
  suppresses it until a later explicit opt-in is recorded.
- A recipient must be verified by the server-side caller. The boundary never
  infers verification or consent from an account email, phone number, or
  in-app preference. Consent must refer to the exact normalized recipient.
- Email addresses are validated and normalized to lowercase. SMS and WhatsApp
  addresses must be E.164 phone numbers.
- The boundary takes no tenant or recipient identity from an HTTP request. No
  HTTP endpoint, contact persistence, provider secret, or live adapter is added
  by this ticket.

## Adapter contract and privacy

Adapters receive only the channel, normalized recipient, approved template
key/parameters, and idempotency key. They receive no organization, membership,
farm, source record, or raw event payload. Logs contain only the channel and
event type on adapter failure; addresses, template values, idempotency keys, and
provider error text are omitted.

The adapter reports acceptance for asynchronous handling, not confirmed
recipient delivery. The caller remains responsible for durable retry state. An
adapter added by a future approved ticket must document its duplicate-send and
retry guarantees. The API registers an empty adapter list by default, and tests
use deterministic in-memory adapters only.
