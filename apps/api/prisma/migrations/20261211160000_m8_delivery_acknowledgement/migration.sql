CREATE TYPE "DeliveryAcknowledgementResult" AS ENUM (
  'ACKNOWLEDGED',
  'DECLINED',
  'UNAVAILABLE'
);

ALTER TABLE "delivery_events"
  ADD COLUMN "recipientAcknowledgement" "DeliveryAcknowledgementResult",
  ADD COLUMN "recipientAcknowledgedAt" TIMESTAMP(3);

-- Existing M8-06 outcome events predate recipient acknowledgement and remain
-- valid. New successful stop outcomes must carry a bounded acknowledgement
-- result; the event timestamp remains the server-recorded attempt time.
ALTER TABLE "delivery_events"
  ADD CONSTRAINT delivery_events_recipient_acknowledgement_integrity CHECK (
    (
      "deliveryStopId" IS NOT NULL
      AND action IN ('COMPLETE', 'PARTIAL')
      AND "recipientAcknowledgement" IS NOT NULL
      AND (
        ("recipientAcknowledgement" = 'ACKNOWLEDGED' AND "recipientAcknowledgedAt" IS NOT NULL)
        OR
        ("recipientAcknowledgement" IN ('DECLINED', 'UNAVAILABLE') AND "recipientAcknowledgedAt" IS NULL)
      )
    )
    OR
    (
      NOT ("deliveryStopId" IS NOT NULL AND action IN ('COMPLETE', 'PARTIAL'))
      AND "recipientAcknowledgement" IS NULL
      AND "recipientAcknowledgedAt" IS NULL
    )
  ) NOT VALID;
