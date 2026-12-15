import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "../../generated/client.js";
import { ManualPaymentProvider } from "./payment-providers/manual-payment.provider.js";
import { assertResultMatchesPayment } from "./payment-settlement.service.js";

const paymentAttempt = {
  id: "attempt-1",
  invoiceId: "invoice-1",
  amount: new Prisma.Decimal("100.00"),
  currency: "INR",
  provider: "MANUAL" as const,
  providerOrderId: null,
  providerPaymentId: null,
};

test("manual provider requires an authorized reviewer and returns normalized verification", async () => {
  const provider = new ManualPaymentProvider();
  await assert.rejects(() => provider.verify(paymentAttempt), /Super Admin/);
  const result = await provider.verify(paymentAttempt, { manualApprovalUserId: "admin-1" });
  assert.equal(result.provider, "MANUAL");
  assert.equal(result.paymentAttemptId, paymentAttempt.id);
  assert.equal(result.amount.toString(), "100");
  assert.equal(result.currency, "INR");
  assert.equal(result.verified, true);
});

test("settlement validation accepts a matching trusted result", async () => {
  const provider = new ManualPaymentProvider();
  const result = await provider.verify(paymentAttempt, { manualApprovalUserId: "admin-1" });
  assert.doesNotThrow(() => assertResultMatchesPayment(paymentAttempt, result));
});

test("settlement validation rejects mismatched attempt, provider, amount, and currency", async () => {
  const provider = new ManualPaymentProvider();
  const result = await provider.verify(paymentAttempt, { manualApprovalUserId: "admin-1" });
  assert.throws(() => assertResultMatchesPayment(paymentAttempt, { ...result, paymentAttemptId: "other" }), /not trusted/);
  assert.throws(() => assertResultMatchesPayment(paymentAttempt, { ...result, provider: "STRIPE" }), /provider/);
  assert.throws(() => assertResultMatchesPayment(paymentAttempt, { ...result, amount: new Prisma.Decimal("99") }), /amount or currency/);
  assert.throws(() => assertResultMatchesPayment(paymentAttempt, { ...result, currency: "USD" }), /amount or currency/);
});
