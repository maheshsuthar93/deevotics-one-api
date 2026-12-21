import { test } from "node:test";
import assert from "node:assert/strict";
import { Prisma } from "../../generated/client.js";
import {
  addBillingPeriod,
  calculateSubscriptionTotal,
  gracePeriodEnd,
  renewalDates,
  subscriptionFeatureEnabled,
  subscriptionAllowsOperationalWrite,
  effectiveSubscriptionStatus,
  effectiveFactoryLimit,
} from "./subscription.utils.js";

test("calculates monthly factory pricing using decimal arithmetic", () => {
  assert.equal(calculateSubscriptionTotal(new Prisma.Decimal("199.95"), 3).toFixed(2), "599.85");
});

test("calculates yearly factory pricing using decimal arithmetic", () => {
  assert.equal(calculateSubscriptionTotal(new Prisma.Decimal("1200.50"), 2).toFixed(2), "2401.00");
});

test("billing boundaries clamp month ends in UTC", () => {
  assert.equal(addBillingPeriod(new Date("2026-01-31T10:00:00.000Z"), "MONTHLY").toISOString(), "2026-02-28T10:00:00.000Z");
  assert.equal(addBillingPeriod(new Date("2026-02-28T10:00:00.000Z"), "MONTHLY").toISOString(), "2026-03-31T10:00:00.000Z");
  assert.equal(addBillingPeriod(new Date("2024-02-29T10:00:00.000Z"), "YEARLY").toISOString(), "2025-02-28T10:00:00.000Z");
});

test("paid grace period is exactly seven days", () => {
  assert.equal(gracePeriodEnd(new Date("2026-01-01T00:00:00.000Z")).toISOString(), "2026-01-08T00:00:00.000Z");
});

test("trial access ends exactly at the trial expiry with no grace", () => {
  const end = new Date("2026-01-08T00:00:00.000Z");
  const dates = { trialEndAt: end, endDate: null, gracePeriodEndAt: null };
  assert.equal(subscriptionAllowsOperationalWrite("TRIAL", dates, new Date("2026-01-07T23:59:59.999Z")), true);
  assert.equal(subscriptionAllowsOperationalWrite("TRIAL", dates, end), false);
});

test("paid access continues through grace and ends at the grace boundary", () => {
  const graceEnd = new Date("2026-01-15T00:00:00.000Z");
  const dates = { trialEndAt: null, endDate: new Date("2026-01-08T00:00:00.000Z"), gracePeriodEndAt: graceEnd };
  assert.equal(subscriptionAllowsOperationalWrite("PAST_DUE", dates, new Date("2026-01-14T23:59:59.999Z")), true);
  assert.equal(subscriptionAllowsOperationalWrite("PAST_DUE", dates, graceEnd), false);
});

test("an expired stored ACTIVE status still gets the full effective grace period", () => {
  const endDate = new Date("2026-01-08T00:00:00.000Z");
  const dates = { trialEndAt: null, endDate, gracePeriodEndAt: null };
  const duringGrace = new Date("2026-01-14T23:59:59.999Z");
  const afterGrace = new Date("2026-01-15T00:00:00.000Z");
  assert.equal(subscriptionAllowsOperationalWrite("ACTIVE", dates, duringGrace), true);
  assert.equal(effectiveSubscriptionStatus("ACTIVE", dates, duringGrace), "PAST_DUE");
  assert.equal(subscriptionAllowsOperationalWrite("ACTIVE", dates, afterGrace), false);
  assert.equal(effectiveSubscriptionStatus("ACTIVE", dates, afterGrace), "EXPIRED");
});

test("suspended and expired subscriptions deny operational writes", () => {
  const dates = { trialEndAt: null, endDate: new Date("2026-01-20T00:00:00.000Z"), gracePeriodEndAt: null };
  const now = new Date("2026-01-10T00:00:00.000Z");
  assert.equal(subscriptionAllowsOperationalWrite("SUSPENDED", dates, now), false);
  assert.equal(subscriptionAllowsOperationalWrite("EXPIRED", dates, now), false);
});

test("cancelling a suspended subscription does not restore access", () => {
  const dates = {
    trialEndAt: null,
    endDate: new Date("2026-01-20T00:00:00.000Z"),
    gracePeriodEndAt: null,
    suspendedAt: new Date("2026-01-09T00:00:00.000Z"),
  };
  assert.equal(subscriptionAllowsOperationalWrite("CANCELLED", dates, new Date("2026-01-10T00:00:00.000Z")), false);
});

test("a submitted future downgrade reserves the lower factory capacity", () => {
  assert.equal(effectiveFactoryLimit(5, 3), 3);
  assert.equal(effectiveFactoryLimit(3, 5), 3);
  assert.equal(effectiveFactoryLimit(3), 3);
});

test("feature snapshots enforce explicit flags and grandfather legacy null snapshots", () => {
  assert.equal(subscriptionFeatureEnabled({ orders: true }, "orders"), true);
  assert.equal(subscriptionFeatureEnabled({ orders: false }, "orders"), false);
  assert.equal(subscriptionFeatureEnabled({}, "orders"), false);
  assert.equal(subscriptionFeatureEnabled(null, "orders"), true);
});

test("renewal before expiry extends from the existing end date", () => {
  const now = new Date("2026-01-10T00:00:00.000Z");
  const result = renewalDates({
    status: "ACTIVE",
    startDate: new Date("2025-12-10T00:00:00.000Z"),
    endDate: new Date("2026-02-10T00:00:00.000Z"),
    gracePeriodEndAt: null,
  }, "MONTHLY", now);
  assert.equal(result.startDate.toISOString(), "2025-12-10T00:00:00.000Z");
  assert.equal(result.endDate.toISOString(), "2026-03-10T00:00:00.000Z");
});

test("renewal during grace extends from the previous expiry", () => {
  const now = new Date("2026-01-12T00:00:00.000Z");
  const result = renewalDates({
    status: "PAST_DUE",
    startDate: new Date("2025-12-12T00:00:00.000Z"),
    endDate: new Date("2026-01-12T00:00:00.000Z"),
    gracePeriodEndAt: new Date("2026-01-19T00:00:00.000Z"),
  }, "MONTHLY", now);
  assert.equal(result.startDate.toISOString(), "2025-12-12T00:00:00.000Z");
  assert.equal(result.endDate.toISOString(), "2026-02-12T00:00:00.000Z");
});

test("renewal after expiry begins a new term at the renewal date", () => {
  const now = new Date("2026-02-01T00:00:00.000Z");
  const result = renewalDates({
    status: "EXPIRED",
    startDate: new Date("2025-12-01T00:00:00.000Z"),
    endDate: new Date("2026-01-01T00:00:00.000Z"),
    gracePeriodEndAt: new Date("2026-01-08T00:00:00.000Z"),
  }, "YEARLY", now);
  assert.equal(result.startDate.toISOString(), "2026-02-01T00:00:00.000Z");
  assert.equal(result.endDate.toISOString(), "2027-02-01T00:00:00.000Z");
});

test("quotations are included for every plan and legacy snapshot", () => {
  for (const snapshot of [null, {}, { quotations: false }, { orders: true }, { quotations: true }]) {
    assert.equal(subscriptionFeatureEnabled(snapshot, "quotations"), true);
  }
});
