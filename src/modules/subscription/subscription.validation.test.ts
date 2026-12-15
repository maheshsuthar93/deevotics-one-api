import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activationInvoiceSchema,
  paymentListSchema,
  platformInvoiceListSchema,
  companyFactoryUpgradeRequestSchema,
  companyRenewalRequestSchema,
  paidSchema,
  paymentSchema,
  planSchema,
} from "./subscription.validation.js";

test("validates plan requirements and decimal string prices", () => {
  const plan = planSchema.parse({
    name: "Standard",
    code: "STANDARD",
    monthlyPricePerFactory: "499.00",
    yearlyPricePerFactory: "4990.00",
  });

  assert.equal(plan.currency, "INR");
  assert.equal(plan.monthlyPricePerFactory, "499.00");
  assert.equal(
    planSchema.safeParse({
      name: "Standard",
      code: "STANDARD",
      monthlyPricePerFactory: "-1.00",
      yearlyPricePerFactory: "4990.00",
    }).success,
    false,
  );
});

test("validates paid activation cycle, quantity, and payment method", () => {
  const result = paidSchema.safeParse({
    planId: "9d4e1aa6-4d3a-4bf6-80f2-b1e7a48e02a3",
    billingCycle: "YEARLY",
    licensedFactoryCount: 2,
    paymentMethod: "UPI",
  });
  assert.equal(result.success, true);
  assert.equal(
    paidSchema.safeParse({
      planId: "9d4e1aa6-4d3a-4bf6-80f2-b1e7a48e02a3",
      billingCycle: "MONTHLY",
      licensedFactoryCount: 1,
      paymentMethod: "CARD",
    }).success,
    false,
  );
  assert.equal(
    paidSchema.safeParse({
      planId: "9d4e1aa6-4d3a-4bf6-80f2-b1e7a48e02a3",
      billingCycle: "WEEKLY",
      licensedFactoryCount: 0,
      paymentMethod: "CARD",
    }).success,
    false,
  );
});

test("requires payment amounts to be decimal strings with at most two places", () => {
  assert.equal(
    paymentSchema.safeParse({ amount: "1250.50", paymentMethod: "CASH" }).success,
    true,
  );
  assert.equal(
    paymentSchema.safeParse({ amount: 1250.5, paymentMethod: "CASH" }).success,
    false,
  );
  assert.equal(
    paymentSchema.safeParse({ amount: "12.345", paymentMethod: "CASH" }).success,
    false,
  );
});

test("validates invoice tax snapshots and requires explicit expiry and supply treatment", () => {
  const valid = {
    planId: "9d4e1aa6-4d3a-4bf6-80f2-b1e7a48e02a3",
    billingCycle: "MONTHLY",
    licensedFactoryCount: 2,
    discountAmount: "0",
    gstRate: "18",
    supplyType: "INTRA_STATE",
    customerName: "Example Furniture Pvt Ltd",
    placeOfSupply: "IN",
    sacCode: "998314",
    sellerDetailsSnapshot: {
      legalName: "Example Manufacturing Pvt Ltd",
      gstin: "27ABCDE1234F1Z5",
      country: "India",
    },
    taxRegistrationStatus: "REGISTERED",
    quoteExpiresAt: new Date(Date.now() + 86400000),
  };
  assert.equal(activationInvoiceSchema.safeParse(valid).success, true);
  assert.equal(
    activationInvoiceSchema.safeParse({ ...valid, supplyType: "ZERO_RATED" }).success,
    false,
  );
  assert.equal(
    activationInvoiceSchema.safeParse({ ...valid, taxRegistrationStatus: "UNREGISTERED" }).success,
    false,
  );
  assert.equal(
    activationInvoiceSchema.safeParse({ ...valid, pricingType: "CUSTOM", customMonthlyPrice: "0" }).success,
    false,
  );
});

test("company renewal requests cannot set negotiated pricing or payment amounts", () => {
  assert.equal(companyRenewalRequestSchema.safeParse({ billingCycle: "YEARLY", licensedFactoryCount: 3 }).success, true);
  assert.equal(companyRenewalRequestSchema.safeParse({ pricingType: "CUSTOM", customMonthlyPrice: "1.00" }).success, false);
  assert.equal(companyRenewalRequestSchema.safeParse({ amount: "1.00" }).success, false);
});

test("factory upgrade request requires a positive requested quantity", () => {
  assert.equal(companyFactoryUpgradeRequestSchema.safeParse({ newFactoryCount: 3 }).success, true);
  assert.equal(companyFactoryUpgradeRequestSchema.safeParse({ newFactoryCount: 0 }).success, false);
});

test("billing filters use the correct statuses and bounded search", () => {
  assert.equal(paymentListSchema.parse({ search: "  ACME ", status: "VERIFIED" }).search, "ACME");
  assert.equal(paymentListSchema.safeParse({ status: "PAID" }).success, false);
  assert.equal(platformInvoiceListSchema.safeParse({ status: "PAID" }).success, true);
  assert.equal(platformInvoiceListSchema.safeParse({ status: "VERIFIED" }).success, false);
  assert.equal(paymentListSchema.safeParse({ search: "x".repeat(121) }).success, false);
});
