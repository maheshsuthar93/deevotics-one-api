import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "../../generated/client.js";
import {
  calculateFactoryUpgradeProration,
  calculateInvoiceTax,
  resolveUnitPrice,
} from "./subscription.pricing.js";

const decimal = (value: string) => new Prisma.Decimal(value);

test("resolves a custom price without changing standard plan pricing", () => {
  const resolved = resolveUnitPrice({
    pricingType: "CUSTOM",
    plan: {
      monthlyPricePerFactory: decimal("6000"),
      yearlyPricePerFactory: decimal("60000"),
    },
    billingCycle: "MONTHLY",
    customMonthlyPrice: decimal("4000"),
  });
  assert.equal(resolved.toString(), "4000");
});

test("accepts negotiated pricing above the standard plan price", () => {
  const resolved = resolveUnitPrice({
    pricingType: "CUSTOM",
    plan: {
      monthlyPricePerFactory: decimal("6000"),
      yearlyPricePerFactory: decimal("60000"),
    },
    billingCycle: "MONTHLY",
    customMonthlyPrice: decimal("8500"),
  });
  assert.equal(resolved.toString(), "8500");
});

test("prorates added factory capacity over the actual paid period", () => {
  const amount = calculateFactoryUpgradeProration({
    unitPrice: decimal("3100"),
    billingCycle: "MONTHLY",
    periodStart: new Date("2026-01-01T00:00:00.000Z"),
    periodEnd: new Date("2026-02-01T00:00:00.000Z"),
    effectiveAt: new Date("2026-01-17T00:00:00.000Z"),
    addedFactoryCount: 1,
  });
  assert.equal(amount.toString(), "1500");
});

test("calculates intra-state GST with reconciling CGST and SGST", () => {
  const tax = calculateInvoiceTax({
    subtotal: decimal("1000"),
    discountAmount: decimal("100"),
    gstRatePercent: decimal("18"),
    supply: "INTRA_STATE",
  });
  assert.equal(tax.taxableAmount.toString(), "900");
  assert.equal(tax.cgstAmount.toString(), "81");
  assert.equal(tax.sgstAmount.toString(), "81");
  assert.equal(tax.totalAmount.toString(), "1062");
});

test("calculates inter-state GST as IGST and allows explicit zero-rated supply", () => {
  const interState = calculateInvoiceTax({
    subtotal: decimal("2500"),
    gstRatePercent: decimal("18"),
    supply: "INTER_STATE",
  });
  assert.equal(interState.igstAmount.toString(), "450");
  const zeroRated = calculateInvoiceTax({
    subtotal: decimal("2500"),
    gstRatePercent: decimal("18"),
    supply: "ZERO_RATED",
  });
  assert.equal(zeroRated.totalTaxAmount.toString(), "0");
});
