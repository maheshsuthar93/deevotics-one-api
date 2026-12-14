-- Keep enum changes in their own migration so new enum values can safely be
-- used by indexes and tables in the following migration.
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PENDING';

CREATE TYPE "SubscriptionPricingType" AS ENUM ('STANDARD', 'CUSTOM');
CREATE TYPE "SubscriptionInvoiceType" AS ENUM ('ACTIVATION', 'RENEWAL', 'FACTORY_UPGRADE');
CREATE TYPE "SubscriptionInvoiceStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED', 'VOID');
CREATE TYPE "SubscriptionActivityType" AS ENUM (
  'TRIAL_CREATED', 'TRIAL_EXPIRED', 'ACTIVATED', 'RENEWED', 'PLAN_CHANGED',
  'FACTORY_COUNT_CHANGED', 'PRICING_CHANGED', 'INVOICE_CREATED',
  'INVOICE_CANCELLED', 'PAYMENT_RECORDED', 'PAYMENT_VERIFIED',
  'PAYMENT_REJECTED', 'PAYMENT_REFUNDED', 'PAST_DUE', 'SUSPENDED',
  'REACTIVATED', 'CANCELLED', 'EXPIRED'
);
