-- Add enum values in an isolated migration so subsequent migrations/code can
-- safely use them on PostgreSQL versions that disallow same-transaction use.
ALTER TYPE "SubscriptionReminderType" ADD VALUE IF NOT EXISTS 'SUBSCRIPTION_EXPIRED';
ALTER TYPE "SubscriptionReminderStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';

ALTER TABLE "SubscriptionReminder"
  ADD COLUMN "claimToken" TEXT,
  ADD COLUMN "claimedAt" TIMESTAMP(3),
  ADD COLUMN "leaseExpiresAt" TIMESTAMP(3);

CREATE INDEX "SubscriptionReminder_status_leaseExpiresAt_idx"
  ON "SubscriptionReminder"("status", "leaseExpiresAt");
