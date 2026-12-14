-- Invoices and the invoice link are additive. Existing payments remain
-- attached to their original subscription and are intentionally not assigned
-- fabricated invoice records.
ALTER TABLE "CompanySubscription" ALTER COLUMN "status" SET DEFAULT 'PENDING';

ALTER TABLE "CompanySubscription"
  ADD COLUMN "pricingType" "SubscriptionPricingType" NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN "customMonthlyPrice" DECIMAL(12,2),
  ADD COLUMN "customYearlyPrice" DECIMAL(12,2),
  ADD COLUMN "currentPeriodStart" TIMESTAMP(3),
  ADD COLUMN "currentPeriodEnd" TIMESTAMP(3);

UPDATE "CompanySubscription"
SET "currentPeriodStart" = "startDate",
    "currentPeriodEnd" = "endDate"
WHERE "startDate" IS NOT NULL OR "endDate" IS NOT NULL;

CREATE TABLE "SubscriptionInvoice" (
  "id" TEXT NOT NULL,
  "invoiceNumber" TEXT,
  "subscriptionId" TEXT NOT NULL,
  "planId" TEXT NOT NULL,
  "type" "SubscriptionInvoiceType" NOT NULL,
  "status" "SubscriptionInvoiceStatus" NOT NULL DEFAULT 'PENDING',
  "billingCycle" "BillingCycle" NOT NULL,
  "pricingType" "SubscriptionPricingType" NOT NULL,
  "planNameSnapshot" TEXT NOT NULL,
  "featuresSnapshot" JSONB,
  "previousFactoryCount" INTEGER,
  "newFactoryCount" INTEGER NOT NULL,
  "unitPrice" DECIMAL(12,2) NOT NULL,
  "customMonthlyPrice" DECIMAL(12,2),
  "customYearlyPrice" DECIMAL(12,2),
  "billingPeriodStart" TIMESTAMP(3) NOT NULL,
  "billingPeriodEnd" TIMESTAMP(3) NOT NULL,
  "effectiveAt" TIMESTAMP(3) NOT NULL,
  "quoteExpiresAt" TIMESTAMP(3),
  "subtotal" DECIMAL(14,2) NOT NULL,
  "discountAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "taxableAmount" DECIMAL(14,2) NOT NULL,
  "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "cgstAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "sgstAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "igstAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "totalTaxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
  "totalAmount" DECIMAL(14,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'INR',
  "customerName" TEXT NOT NULL,
  "customerGstin" TEXT,
  "billingAddress" TEXT,
  "placeOfSupply" TEXT,
  "sacCode" TEXT,
  "sellerDetailsSnapshot" JSONB,
  "issuedAt" TIMESTAMP(3),
  "dueDate" TIMESTAMP(3),
  "paidAt" TIMESTAMP(3),
  "appliedAt" TIMESTAMP(3),
  "cancelledAt" TIMESTAMP(3),
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SubscriptionInvoice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SubscriptionInvoice_factory_count_check" CHECK ("newFactoryCount" > 0),
  CONSTRAINT "SubscriptionInvoice_period_check" CHECK ("billingPeriodEnd" > "billingPeriodStart"),
  CONSTRAINT "SubscriptionInvoice_money_nonnegative_check" CHECK (
    "subtotal" >= 0 AND "discountAmount" >= 0 AND "taxableAmount" >= 0 AND
    "gstRate" >= 0 AND "cgstAmount" >= 0 AND "sgstAmount" >= 0 AND
    "igstAmount" >= 0 AND "totalTaxAmount" >= 0 AND "totalAmount" >= 0
  ),
  CONSTRAINT "SubscriptionInvoice_discount_bounded_check" CHECK ("discountAmount" <= "subtotal"),
  CONSTRAINT "SubscriptionInvoice_tax_reconciliation_check" CHECK (
    "taxableAmount" = "subtotal" - "discountAmount" AND
    "totalTaxAmount" = "cgstAmount" + "sgstAmount" + "igstAmount" AND
    "totalAmount" = "taxableAmount" + "totalTaxAmount"
  )
);

CREATE TABLE "SubscriptionActivityLog" (
  "id" TEXT NOT NULL,
  "subscriptionId" TEXT NOT NULL,
  "performedById" TEXT,
  "type" "SubscriptionActivityType" NOT NULL,
  "description" TEXT,
  "previousData" JSONB,
  "newData" JSONB,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SubscriptionActivityLog_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "SubscriptionPayment"
  ALTER COLUMN "amount" TYPE DECIMAL(14,2),
  ADD COLUMN "invoiceId" TEXT,
  ADD COLUMN "rejectedAt" TIMESTAMP(3),
  ADD COLUMN "rejectionReason" TEXT,
  ADD COLUMN "refundedAt" TIMESTAMP(3);

ALTER TABLE "SubscriptionInvoice"
  ADD CONSTRAINT "SubscriptionInvoice_subscriptionId_fkey"
  FOREIGN KEY ("subscriptionId") REFERENCES "CompanySubscription"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SubscriptionInvoice_planId_fkey"
  FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "SubscriptionActivityLog"
  ADD CONSTRAINT "SubscriptionActivityLog_subscriptionId_fkey"
  FOREIGN KEY ("subscriptionId") REFERENCES "CompanySubscription"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "SubscriptionActivityLog_performedById_fkey"
  FOREIGN KEY ("performedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SubscriptionPayment"
  ADD CONSTRAINT "SubscriptionPayment_invoiceId_fkey"
  FOREIGN KEY ("invoiceId") REFERENCES "SubscriptionInvoice"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- NOT VALID constraints preserve uncertain historical values but protect all
-- future writes. Validate these after reviewing existing rows in deployment.
ALTER TABLE "SubscriptionPlan"
  ADD CONSTRAINT "SubscriptionPlan_prices_positive_check"
  CHECK ("monthlyPricePerFactory" > 0 AND "yearlyPricePerFactory" > 0) NOT VALID;
ALTER TABLE "CompanySubscription"
  ADD CONSTRAINT "CompanySubscription_factory_count_positive_check"
  CHECK ("licensedFactoryCount" > 0) NOT VALID,
  ADD CONSTRAINT "CompanySubscription_current_period_consistency_check"
  CHECK (
    "currentPeriodStart" IS NULL OR "currentPeriodEnd" IS NULL OR
    "currentPeriodEnd" > "currentPeriodStart"
  ) NOT VALID,
  ADD CONSTRAINT "CompanySubscription_end_date_sync_check"
  CHECK ("endDate" IS NULL OR "currentPeriodEnd" IS NULL OR "endDate" = "currentPeriodEnd") NOT VALID;
ALTER TABLE "SubscriptionPayment"
  ADD CONSTRAINT "SubscriptionPayment_amount_positive_check"
  CHECK ("amount" > 0) NOT VALID;

CREATE UNIQUE INDEX "SubscriptionInvoice_invoiceNumber_key" ON "SubscriptionInvoice"("invoiceNumber");
CREATE INDEX "SubscriptionInvoice_subscriptionId_status_idx" ON "SubscriptionInvoice"("subscriptionId", "status");
CREATE INDEX "SubscriptionInvoice_status_dueDate_idx" ON "SubscriptionInvoice"("status", "dueDate");
CREATE INDEX "SubscriptionInvoice_planId_idx" ON "SubscriptionInvoice"("planId");
CREATE INDEX "SubscriptionInvoice_effectiveAt_appliedAt_idx" ON "SubscriptionInvoice"("effectiveAt", "appliedAt");
CREATE UNIQUE INDEX "SubscriptionInvoice_one_pending_per_subscription_key"
  ON "SubscriptionInvoice"("subscriptionId") WHERE "status" = 'PENDING';
CREATE INDEX "SubscriptionActivityLog_subscriptionId_createdAt_idx" ON "SubscriptionActivityLog"("subscriptionId", "createdAt");
CREATE INDEX "SubscriptionActivityLog_performedById_idx" ON "SubscriptionActivityLog"("performedById");
CREATE INDEX "SubscriptionActivityLog_type_idx" ON "SubscriptionActivityLog"("type");
CREATE INDEX "SubscriptionPayment_invoiceId_status_idx" ON "SubscriptionPayment"("invoiceId", "status");
CREATE INDEX "SubscriptionPayment_transactionReference_idx" ON "SubscriptionPayment"("transactionReference");
CREATE INDEX "SubscriptionPlan_isActive_sortOrder_idx" ON "SubscriptionPlan"("isActive", "sortOrder");
CREATE INDEX "CompanySubscription_status_currentPeriodEnd_idx" ON "CompanySubscription"("status", "currentPeriodEnd");
CREATE INDEX "CompanySubscription_status_gracePeriodEndAt_idx" ON "CompanySubscription"("status", "gracePeriodEndAt");
CREATE INDEX "CompanySubscription_planId_idx" ON "CompanySubscription"("planId");

-- Include PENDING in the one-current-subscription invariant. The enum value was
-- added by the prior migration so PostgreSQL can safely use it here.
DROP INDEX "CompanySubscription_one_current_per_company";
CREATE UNIQUE INDEX "CompanySubscription_one_current_per_company"
ON "CompanySubscription" ("companyId")
WHERE "status" IN ('PENDING', 'TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED');

-- Legacy payments have invoiceId NULL; verified invoice settlements are unique.
CREATE UNIQUE INDEX "SubscriptionPayment_one_verified_per_invoice"
ON "SubscriptionPayment" ("invoiceId")
WHERE "invoiceId" IS NOT NULL AND "status" = 'VERIFIED';

CREATE FUNCTION prevent_subscription_activity_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Subscription activity history is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "SubscriptionActivityLog_append_only"
BEFORE UPDATE OR DELETE ON "SubscriptionActivityLog"
FOR EACH ROW EXECUTE FUNCTION prevent_subscription_activity_mutation();
