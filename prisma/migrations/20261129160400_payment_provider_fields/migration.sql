ALTER TABLE "SubscriptionPayment"
  ALTER COLUMN "paymentMethod" DROP NOT NULL,
  ADD COLUMN "provider" "PaymentProvider" NOT NULL DEFAULT 'MANUAL',
  ADD COLUMN "providerOrderId" TEXT,
  ADD COLUMN "providerPaymentId" TEXT,
  ADD COLUMN "providerRefundId" TEXT,
  ADD COLUMN "providerMetadata" JSONB,
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "failedAt" TIMESTAMP(3),
  ADD COLUMN "failureReason" TEXT;

CREATE UNIQUE INDEX "SubscriptionPayment_idempotencyKey_key"
  ON "SubscriptionPayment"("idempotencyKey");
CREATE UNIQUE INDEX "SubscriptionPayment_provider_providerPaymentId_key"
  ON "SubscriptionPayment"("provider", "providerPaymentId");
CREATE INDEX "SubscriptionPayment_providerOrderId_idx"
  ON "SubscriptionPayment"("providerOrderId");
CREATE INDEX "SubscriptionPayment_provider_status_idx"
  ON "SubscriptionPayment"("provider", "status");
