ALTER TABLE "SubscriptionActivityLog"
  ADD COLUMN "eventKey" TEXT,
  ADD COLUMN "reminderKey" TEXT,
  ADD COLUMN "reminderKind" TEXT,
  ADD COLUMN "reminderScheduledFor" TIMESTAMP(3),
  ADD COLUMN "reminderLeaseExpiresAt" TIMESTAMP(3);

-- Preserve reminder queue and delivery history in the append-only activity log
-- before removing the sixth table. A stable unique event key deduplicates the
-- queued record. Delivery/claim state is represented by later immutable events.
INSERT INTO "SubscriptionActivityLog" (
  "id", "subscriptionId", "type", "description", "metadata",
  "eventKey", "reminderKey", "reminderKind", "reminderScheduledFor", "createdAt"
)
SELECT
  'legacy-reminder-queued-' || r."id",
  r."subscriptionId",
  'REMINDER_QUEUED',
  'Reminder queued (migrated)',
  jsonb_build_object('legacyStatus', r."status"::text, 'legacyReminderId', r."id"),
  'legacy-reminder-' || r."id" || ':queued',
  r."subscriptionId" || ':' || r."type"::text || ':' || to_char(r."scheduledFor" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  r."type"::text,
  r."scheduledFor",
  r."createdAt"
FROM "SubscriptionReminder" r;

INSERT INTO "SubscriptionActivityLog" (
  "id", "subscriptionId", "type", "description", "metadata",
  "eventKey", "reminderKey", "reminderKind", "reminderScheduledFor", "createdAt"
)
SELECT
  'legacy-reminder-sent-' || r."id",
  r."subscriptionId",
  'REMINDER_SENT',
  'Reminder sent (migrated)',
  jsonb_build_object('legacyStatus', r."status"::text, 'legacyReminderId', r."id"),
  'legacy-reminder-' || r."id" || ':sent',
  r."subscriptionId" || ':' || r."type"::text || ':' || to_char(r."scheduledFor" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  r."type"::text,
  r."scheduledFor",
  COALESCE(r."sentAt", r."createdAt")
FROM "SubscriptionReminder" r
WHERE r."status" = 'SENT';

INSERT INTO "SubscriptionActivityLog" (
  "id", "subscriptionId", "type", "description", "metadata",
  "eventKey", "reminderKey", "reminderKind", "reminderScheduledFor", "reminderLeaseExpiresAt", "createdAt"
)
SELECT
  'legacy-reminder-claim-' || r."id",
  r."subscriptionId",
  'REMINDER_CLAIMED',
  'Reminder claim migrated',
  jsonb_build_object('legacyStatus', r."status"::text, 'legacyReminderId', r."id"),
  'legacy-reminder-' || r."id" || ':claim',
  r."subscriptionId" || ':' || r."type"::text || ':' || to_char(r."scheduledFor" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  r."type"::text,
  r."scheduledFor",
  COALESCE(r."claimedAt", r."createdAt") + INTERVAL '5 minutes',
  COALESCE(r."claimedAt", r."createdAt")
FROM "SubscriptionReminder" r
WHERE r."status" = 'PROCESSING';

INSERT INTO "SubscriptionActivityLog" (
  "id", "subscriptionId", "type", "description", "metadata",
  "eventKey", "reminderKey", "reminderKind", "reminderScheduledFor", "createdAt"
)
SELECT
  'legacy-reminder-failed-' || r."id",
  r."subscriptionId",
  'REMINDER_FAILED',
  'Reminder delivery failed (migrated)',
  jsonb_build_object('legacyStatus', r."status"::text, 'legacyReminderId', r."id", 'lastError', r."lastError"),
  'legacy-reminder-' || r."id" || ':failed',
  r."subscriptionId" || ':' || r."type"::text || ':' || to_char(r."scheduledFor" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  r."type"::text,
  r."scheduledFor",
  r."createdAt"
FROM "SubscriptionReminder" r
WHERE r."status" = 'FAILED';

CREATE UNIQUE INDEX "SubscriptionActivityLog_eventKey_key"
  ON "SubscriptionActivityLog"("eventKey");
CREATE INDEX "SubscriptionActivityLog_reminderKey_createdAt_idx"
  ON "SubscriptionActivityLog"("reminderKey", "createdAt");
CREATE INDEX "SubscriptionActivityLog_type_reminderScheduledFor_idx"
  ON "SubscriptionActivityLog"("type", "reminderScheduledFor");

DROP TABLE "SubscriptionReminder";
DROP TYPE "SubscriptionReminderStatus";
DROP TYPE "SubscriptionReminderType";
