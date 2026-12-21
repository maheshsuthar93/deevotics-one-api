// npm run build && node --experimental-test-module-mocks scripts/test-company-billing.mjs
import assert from "node:assert/strict";
import { mock } from "node:test";
import { prisma as real } from "../dist/config/prisma.js?integration";
assert(
  ["127.0.0.1", "localhost"].includes(
    new URL(process.env.DATABASE_URL).hostname,
  ),
);
const rollback = new Error("Rollback test fixtures");
try {
  await real.$transaction(
    async (tx) => {
      // Bind all imported services to this single rollback-only database transaction.
      const db = new Proxy(tx, {
        get(target, key) {
          if (key === "$transaction")
            return (operation) =>
              Array.isArray(operation) ? Promise.all(operation) : operation(db);
          return Reflect.get(target, key);
        },
      });
      mock.module("../dist/config/prisma.js", { namedExports: { prisma: db } });
      const { createTrial, companyAccess } =
        await import("../dist/modules/subscription/subscription.service.js");
      const { createActivationInvoice, createRenewalInvoice } =
        await import("../dist/modules/subscription/subscription-invoice.service.js");
      const { createManualPaymentAttempt } =
        await import("../dist/modules/subscription/payment-attempt.service.js");
      const { ManualPaymentProvider } =
        await import("../dist/modules/subscription/payment-providers/manual-payment.provider.js");
      const { PaymentSettlementService } =
        await import("../dist/modules/subscription/payment-settlement.service.js");
      const { applyPaidInvoiceEntitlement } =
        await import("../dist/modules/subscription/subscription-entitlement.service.js");
      const { change, detail, summary, options } =
        await import("../dist/modules/quotation/quotation.service.js");
      const { authorizeModule } =
        await import("../dist/middleware/authorization.js");
      const companyId = crypto.randomUUID(),
        actor = crypto.randomUUID(),
        user = crypto.randomUUID();
      await db.company.create({
        data: { id: companyId, name: "Company billing fixture " + companyId },
      });
      await db.platformUser.create({
        data: {
          id: actor,
          name: "Fixture",
          email: actor + "@example.invalid",
          passwordHash: "disabled",
        },
      });
      await db.user.create({
        data: {
          id: user,
          companyId,
          name: "Fixture",
          email: user + "@example.invalid",
          passwordHash: "disabled",
          role: "ADMIN",
        },
      });
      const plans = Object.fromEntries(
        (await db.subscriptionPlan.findMany()).map((p) => [p.code, p.id]),
      );
      const trial = await createTrial(companyId, plans.QUOTATION, actor);
      assert.equal(trial.licensedFactoryCount, 0);
      assert.equal(await db.factory.count({ where: { companyId } }), 0);
      async function access(module, method = "GET", role = "ADMIN") {
        let result = 0;
        const guard = authorizeModule(module);
        await guard(
          { method, originalUrl: "/api/quotations/id/convert-to-order" },
          {
            locals: { authUser: { companyId, role } },
            status(n) {
              result = n;
              return this;
            },
            json() {},
          },
          () => {
            result = 200;
          },
        );
        return result;
      }
      assert.equal(await access("quotations"), 200);
      assert.equal(await access("quotations", "GET", "OPERATOR"), 403);
      for (const module of [
        "orders",
        "factories",
        "inventory",
        "production",
        "warehouses",
        "shipments",
        "dashboard",
      ]) {
        assert.equal(await access(module), 403);
        assert.equal(await access(module, "POST"), 403);
      }
      const customerId = (
        await db.customer.create({ data: { name: "Buyer", companyId } })
      ).id;
      const projectId = (
        await db.project.create({
          data: { companyId, customerId, name: "Test" },
        })
      ).id;
      const quote = await change(companyId, user, "create", {
        customerId,
        projectId,
        quotationDate: "2026-12-21",
        items: [
          { name: "Test", unit: "PCS", quantity: 2, unitPrice: 50, taxRate: 0 },
        ],
      });
      assert("id" in quote);
      await change(companyId, user, "send", {}, quote.id);
      await change(companyId, user, "approve", {}, quote.id);
      assert.equal((await summary(companyId)).counts.APPROVED, 1);
      const terms = (code, count, price) => ({
        planId: plans[code],
        billingCycle: "MONTHLY",
        pricingType: "CUSTOM",
        licensedFactoryCount: count,
        customMonthlyPrice: price,
        discountAmount: "0",
        gstRate: "5",
        supplyType: "INTRA_STATE",
        customerName: "Buyer",
        placeOfSupply: "Test",
        sacCode: "test",
        sellerDetailsSnapshot: {
          legalName: "Fixture",
          country: "India",
          gstin: "fixture",
        },
        taxRegistrationStatus: "REGISTERED",
        quoteExpiresAt: new Date(Date.now() + 86400000),
      });
      async function pay(invoiceId) {
        const { payment } = await createManualPaymentAttempt({
          companyId,
          invoiceId,
          performedById: user,
          paymentMethod: "CASH",
          idempotencyKey: crypto.randomUUID(),
        });
        const result = await new ManualPaymentProvider().verify(payment, {
          manualApprovalUserId: actor,
        });
        await new PaymentSettlementService().settle({
          result,
          verifiedById: actor,
        });
      }
      const activation = await createActivationInvoice(
        companyId,
        terms("QUOTATION", 0, "1999"),
        actor,
      );
      assert.equal(activation.invoice.totalAmount.toFixed(2), "2098.95");
      await pay(activation.invoice.id);
      const current = () =>
        db.companySubscription.findUniqueOrThrow({ where: { id: trial.id } });
      assert.equal((await current()).totalAmountSnapshot.toString(), "1999");
      await db.companySubscription.update({
        where: { id: trial.id },
        data: {
          status: "PAST_DUE",
          gracePeriodEndAt: new Date(Date.now() + 86400000),
        },
      });
      assert.equal(await access("quotations"), 200);
      assert.equal(await access("orders"), 403);
      await db.companySubscription.update({
        where: { id: trial.id },
        data: { gracePeriodEndAt: new Date(0) },
      });
      assert.equal(await access("quotations"), 403);
      await db.companySubscription.update({
        where: { id: trial.id },
        data: { status: "ACTIVE", gracePeriodEndAt: null },
      });
      const schedule = async (code, count, price) => {
        const { invoice } = await createRenewalInvoice(
          trial.id,
          terms(code, count, price),
          actor,
        );
        await pay(invoice.id);
        assert(invoice.effectiveAt > new Date());
        return invoice;
      };
      const apply = (invoice) =>
        db.$transaction((tx) =>
          applyPaidInvoiceEntitlement(tx, invoice.id, invoice.effectiveAt),
        );
      const basic = await schedule("BASIC", 1, "14999");
      assert.equal(await access("orders"), 403);
      await apply(basic);
      assert.equal(await access("orders", "POST"), 200);
      const factoryId = (
        await db.factory.create({ data: { companyId, name: "Factory" } })
      ).id;
      await change(
        companyId,
        user,
        "convert-to-order",
        { factoryId },
        quote.id,
      );
      await assert.rejects(
        createRenewalInvoice(trial.id, terms("QUOTATION", 0, "1499"), actor),
        /outstanding work/,
      );
      await db.order.updateMany({
        where: { companyId },
        data: { status: "DELIVERED" },
      });
      const downgrade = await schedule("QUOTATION", 0, "1499");
      await db.order.updateMany({
        where: { companyId },
        data: { status: "IN_PRODUCTION" },
      });
      await assert.rejects(apply(downgrade), /outstanding work/);
      await db.order.updateMany({
        where: { companyId },
        data: { status: "DELIVERED" },
      });
      await apply(downgrade);
      assert.equal(await access("orders"), 403);
      assert.equal((await options(companyId, false)).factories.length, 0);
      assert.equal(
        await db.factory.count({ where: { companyId, isActive: true } }),
        1,
      );
      assert.equal((await detail(companyId, quote.id)).status, "CONVERTED");
      const professional = await schedule("PROFESSIONAL", 3, "18000");
      await apply(professional);
      assert.equal((await current()).totalAmountSnapshot.toString(), "54000");
      await apply(await schedule("ENTERPRISE", 1, "21000"));
      assert((await companyAccess(companyId)).features.production);
      assert.equal(
        (
          await db.subscriptionInvoice.findUniqueOrThrow({
            where: { id: activation.invoice.id },
          })
        ).totalAmount.toFixed(2),
        "2098.95",
      );

      throw rollback;
    },
    { timeout: 30000 },
  );
} catch (error) {
  if (error !== rollback) throw error;
} finally {
  mock.restoreAll();
  await real.$disconnect();
}
console.log("Company billing integration passed and rolled back");
