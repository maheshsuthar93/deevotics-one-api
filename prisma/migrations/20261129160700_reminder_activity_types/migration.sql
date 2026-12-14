-- Keep enum extensions separate; PostgreSQL only permits using these new
-- values after this migration commits.
ALTER TYPE "SubscriptionActivityType" ADD VALUE IF NOT EXISTS 'REMINDER_QUEUED';
ALTER TYPE "SubscriptionActivityType" ADD VALUE IF NOT EXISTS 'REMINDER_CLAIMED';
ALTER TYPE "SubscriptionActivityType" ADD VALUE IF NOT EXISTS 'REMINDER_SENT';
ALTER TYPE "SubscriptionActivityType" ADD VALUE IF NOT EXISTS 'REMINDER_FAILED';
