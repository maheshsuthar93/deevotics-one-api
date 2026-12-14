CREATE TYPE "SubscriptionReminderType" AS ENUM (
  'TRIAL_ENDING_3_DAYS',
  'TRIAL_ENDING_1_DAY',
  'SUBSCRIPTION_ENDING_7_DAYS',
  'SUBSCRIPTION_ENDING_3_DAYS',
  'GRACE_PERIOD_ENDING_3_DAYS',
  'GRACE_PERIOD_ENDING_1_DAY'
);

CREATE TYPE "SubscriptionReminderStatus" AS ENUM ('QUEUED', 'SENT', 'FAILED');

CREATE TABLE "SubscriptionReminder" (
  "id" TEXT NOT NULL,
  "subscriptionId" TEXT NOT NULL,
  "type" "SubscriptionReminderType" NOT NULL,
  "scheduledFor" TIMESTAMP(3) NOT NULL,
  "status" "SubscriptionReminderStatus" NOT NULL DEFAULT 'QUEUED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sentAt" TIMESTAMP(3),
  "lastError" TEXT,

  CONSTRAINT "SubscriptionReminder_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SubscriptionReminder_subscriptionId_fkey"
    FOREIGN KEY ("subscriptionId") REFERENCES "CompanySubscription"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "SubscriptionReminder_subscriptionId_type_scheduledFor_key"
  ON "SubscriptionReminder"("subscriptionId", "type", "scheduledFor");

CREATE INDEX "SubscriptionReminder_status_scheduledFor_idx"
  ON "SubscriptionReminder"("status", "scheduledFor");
