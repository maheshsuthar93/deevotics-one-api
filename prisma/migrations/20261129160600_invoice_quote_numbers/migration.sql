ALTER TABLE "SubscriptionInvoice" ADD COLUMN "quoteNumber" TEXT;

-- Quote IDs are not legal invoice numbers. The invoice table is introduced in
-- this migration chain; if a deployment already has draft rows, derive a
-- stable quote reference from the immutable record ID only.
UPDATE "SubscriptionInvoice"
SET "quoteNumber" = 'SIQ-' || "id"
WHERE "quoteNumber" IS NULL;

ALTER TABLE "SubscriptionInvoice" ALTER COLUMN "quoteNumber" SET NOT NULL;
CREATE UNIQUE INDEX "SubscriptionInvoice_quoteNumber_key"
  ON "SubscriptionInvoice"("quoteNumber");
