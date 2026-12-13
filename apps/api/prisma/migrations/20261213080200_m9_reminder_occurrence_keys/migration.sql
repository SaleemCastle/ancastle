ALTER TABLE "notification_outbox_events"
  ADD COLUMN "occurrenceKey" VARCHAR(40) NOT NULL DEFAULT 'SOURCE_EVENT';

DROP INDEX "notification_outbox_events_organizationId_sourceType_sourceId_key";

CREATE UNIQUE INDEX "notification_outbox_events_source_occurrence_key"
  ON "notification_outbox_events"(
    "organizationId",
    "sourceType",
    "sourceId",
    "occurrenceKey"
  );
