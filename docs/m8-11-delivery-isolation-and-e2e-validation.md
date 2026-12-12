# M8-11 Delivery isolation and end-to-end validation

This card validates delivery planning and customer handover across the API,
PostgreSQL ledger, and browser UI. The browser journey runs through the real
API and web application using the existing disposable-database E2E runner.

## Covered behavior

- A confirmed order can be scheduled, assigned, rescheduled, marked ready, and
  dispatched. Replaying a dispatch with the same idempotency key returns the
  original result.
- A different organization and farm cannot read the run.
- A partial handover records the recipient response as metadata in immutable
  event history and posts only the exact received quantity to M5 fulfilment.
- The resulting fulfilment reference and inventory ISSUE movement are each
  created once. Delivery does not issue an invoice or create a payment.
- A failed attempt is idempotent, releases its reservation, records one FAIL
  event, and creates no fulfilment or inventory movement.

These tests exercise previously separate guarantees together; the scheduling,
assignment, reschedule, ready, dispatch, outcome and history routes remain
covered by the focused fulfilment integration suite.

## Run the delivery browser journey

```sh
ANCASTLE_E2E_SALES_FULFILMENT=1 pnpm --filter @ancastle/web test:e2e:delivery
```

The command uses `apps/web/e2e/run-poultry.mjs`, which creates and disposes an
owned PostgreSQL database and enables sales fulfilment only for the isolated
API process. The production default remains disabled. The focused API test is
in `apps/api/src/modules/fulfilments/fulfilments.integration.spec.ts`.

## Limits

Recipient acknowledgement is metadata only: no names, signatures, images,
attachments, GPS, or external storage. This validation does not add route
optimization, live location, messaging, delivery fees, invoice issuance, or
payment processing. Acknowledging handover does not change the rule that actual
received quantities are the only quantities posted to fulfilment and inventory.
