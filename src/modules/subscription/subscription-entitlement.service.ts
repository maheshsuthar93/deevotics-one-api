import {planAmount} from "./subscription.pricing.js";
import { companyPlan,checkOpenWork,catalogFeatures,DowngradeConflict } from "./plan-policy.js";
import { Prisma, SubscriptionInvoiceType } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";
import { runSerializable } from "./serializable-transaction.js";

export async function applyPaidInvoiceEntitlement(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  now = new Date(),
) {
  const invoice = await tx.subscriptionInvoice.findUnique({
    where: { id: invoiceId },
    include: { subscription: true, plan:true },
  });
  if (!invoice) throw new Error("Invoice not found");
  if (invoice.status !== "PAID") throw new Error("Only a paid invoice can apply entitlements");
  if (invoice.appliedAt) return invoice.subscription;
  if (invoice.effectiveAt > now) return invoice.subscription;

  const subscription = invoice.subscription;
  if (invoice.type === "RENEWAL" && subscription.status === "SUSPENDED") {
    throw new Error("A renewal cannot reactivate a suspended subscription without Super Admin action");
  }
  if (invoice.type === "FACTORY_UPGRADE" && subscription.status !== "ACTIVE") {
    throw new Error("Factory upgrade entitlement requires an active subscription");
  }
  const activeFactoryCount = await tx.factory.count({
    where: { companyId: subscription.companyId, isActive: true },
  });
  if(invoice.newFactoryCount===0){
    if(invoice.plan.code!==companyPlan)throw Error("Invalid company billing plan");
    await checkOpenWork(tx,subscription.companyId);
  } else if (activeFactoryCount > invoice.newFactoryCount) {
    throw new Error(`Invoice factory quantity is below the ${activeFactoryCount} active factories`);
  }
  const newSubscriptionData: Prisma.CompanySubscriptionUpdateInput = {
    plan: { connect: { id: invoice.planId } },
    billingCycle: invoice.billingCycle,
    pricingType: invoice.pricingType,
    licensedFactoryCount: invoice.newFactoryCount,
    planNameSnapshot: invoice.planNameSnapshot,
    unitPriceSnapshot: invoice.unitPrice,
    totalAmountSnapshot: planAmount(invoice.plan.code,invoice.unitPrice,invoice.newFactoryCount),
    customMonthlyPrice: invoice.customMonthlyPrice,
    customYearlyPrice: invoice.customYearlyPrice,
    featuresSnapshot: catalogFeatures(invoice.plan?.code??"",invoice.featuresSnapshot),
    currency: invoice.currency,
    status: "ACTIVE",
    gracePeriodEndAt: null,
    suspendedAt: null,
  };
  if (invoice.type === "FACTORY_UPGRADE") {
    // Factory upgrades preserve current period boundaries and original start date.
  } else {
    newSubscriptionData.startDate = subscription.startDate ?? invoice.billingPeriodStart;
    newSubscriptionData.currentPeriodStart = invoice.billingPeriodStart;
    newSubscriptionData.currentPeriodEnd = invoice.billingPeriodEnd;
    newSubscriptionData.endDate = invoice.billingPeriodEnd;
    newSubscriptionData.activatedAt = subscription.activatedAt ?? now;
  }

  const changed = await tx.subscriptionInvoice.updateMany({
    where: { id: invoice.id, status: "PAID", appliedAt: null, effectiveAt: { lte: now } },
    data: { appliedAt: now },
  });
  if (changed.count !== 1) {
    const latest = await tx.subscriptionInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
    if (latest.appliedAt) return tx.companySubscription.findUniqueOrThrow({ where: { id: subscription.id } });
    throw new Error("Invoice entitlement changed concurrently");
  }

  const updated = await tx.companySubscription.update({ where: { id: subscription.id }, data: newSubscriptionData });
  const activityType = invoice.type === "ACTIVATION"
    ? "ACTIVATED"
    : invoice.type === "RENEWAL"
      ? "RENEWED"
      : "FACTORY_COUNT_CHANGED";
  await tx.subscriptionActivityLog.create({
    data: {
      subscriptionId: subscription.id,
      type: activityType,
      description: `Paid ${invoice.type.toLowerCase()} invoice applied`,
      previousData: { status: subscription.status, licensedFactoryCount: subscription.licensedFactoryCount },
      newData: { status: updated.status, licensedFactoryCount: updated.licensedFactoryCount, periodEnd: updated.currentPeriodEnd?.toISOString() ?? null },
      metadata: { invoiceId: invoice.id },
    },
  });
  if (invoice.type === "RENEWAL" && subscription.planId !== invoice.planId) {
    await tx.subscriptionActivityLog.create({
      data: {
        subscriptionId: subscription.id,
        type: "PLAN_CHANGED",
        description: "Renewal applied a scheduled plan change",
        previousData: { planId: subscription.planId, planName: subscription.planNameSnapshot },
        newData: { planId: invoice.planId, planName: invoice.planNameSnapshot },
        metadata: { invoiceId: invoice.id },
      },
    });
  }
  if (subscription.licensedFactoryCount !== invoice.newFactoryCount) {
    await tx.subscriptionActivityLog.create({
      data: {
        subscriptionId: subscription.id,
        type: "FACTORY_COUNT_CHANGED",
        description: "Paid invoice changed licensed factory quantity",
        previousData: { licensedFactoryCount: subscription.licensedFactoryCount },
        newData: { licensedFactoryCount: invoice.newFactoryCount },
        metadata: { invoiceId: invoice.id },
      },
    });
  }
  const sameDecimal = (left: Prisma.Decimal | null, right: Prisma.Decimal | null) =>
    left === null ? right === null : right !== null && left.equals(right);
  if (subscription.pricingType !== invoice.pricingType ||
    subscription.billingCycle !== invoice.billingCycle ||
    !subscription.unitPriceSnapshot.equals(invoice.unitPrice) ||
    !sameDecimal(subscription.customMonthlyPrice, invoice.customMonthlyPrice) ||
    !sameDecimal(subscription.customYearlyPrice, invoice.customYearlyPrice)) {
    await tx.subscriptionActivityLog.create({
      data: {
        subscriptionId: subscription.id,
        type: "PRICING_CHANGED",
        description: "Paid invoice applied updated pricing terms",
        previousData: { pricingType: subscription.pricingType, billingCycle: subscription.billingCycle, unitPrice: subscription.unitPriceSnapshot.toString(), monthly: subscription.customMonthlyPrice?.toString() ?? null, yearly: subscription.customYearlyPrice?.toString() ?? null },
        newData: { pricingType: invoice.pricingType, billingCycle: invoice.billingCycle, unitPrice: invoice.unitPrice.toString(), monthly: invoice.customMonthlyPrice?.toString() ?? null, yearly: invoice.customYearlyPrice?.toString() ?? null },
        metadata: { invoiceId: invoice.id },
      },
    });
  }
  return updated;
}

export const paidInvoiceEntitlementTypes: SubscriptionInvoiceType[] = ["ACTIVATION", "RENEWAL", "FACTORY_UPGRADE"];

export async function applyDuePaidInvoiceEntitlements(now = new Date(), companyId?: string) {
  const due = await prisma.subscriptionInvoice.findMany({
    where: {
      status: "PAID",
      appliedAt: null,
      effectiveAt: { lte: now },
      ...(companyId ? { subscription: { companyId } } : {}),
    },
    select: { id: true },
    orderBy: { effectiveAt: "asc" },
    take: 100,
  });
  let applied = 0;
  const conflicts:string[]=[];
  for (const invoice of due) {
    try { await runSerializable(async (tx) => {
      const subscription = await applyPaidInvoiceEntitlement(tx, invoice.id, now);
      if (subscription) applied += 1;
    }); } catch(error){
      if(!(error instanceof DowngradeConflict))throw error;
      // Preserve current access for completing work. The paid change remains pending.
      conflicts.push(error.message);
    }
  }
  return { considered: due.length, applied, conflicts };
}
