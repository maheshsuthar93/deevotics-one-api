import { capacity,companyPlan,checkOpenWork } from "./plan-policy.js";
import { BillingCycle, Prisma, SubscriptionInvoiceType, SubscriptionPricingType } from "../../generated/client.js";
import { randomUUID } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import { runSerializable } from "./serializable-transaction.js";
import { calculateFactoryUpgradeProration, calculateInvoiceTax, planAmount, resolveUnitPrice } from "./subscription.pricing.js";
import { addBillingPeriod } from "./subscription.utils.js";
import type { InvoiceSupplyType, TaxRegistrationStatus } from "./subscription.validation.js";

type TaxSnapshotInput = {
  discountAmount: string;
  gstRate: string;
  supplyType: InvoiceSupplyType;
  customerName: string;
  customerGstin?: string;
  billingAddress?: string;
  placeOfSupply: string;
  sacCode: string;
  sellerDetailsSnapshot: {
    legalName: string;
    gstin?: string;
    address?: string;
    state?: string;
    stateCode?: string;
    country: string;
    email?: string;
    phone?: string;
  };
  taxRegistrationStatus: TaxRegistrationStatus;
  quoteExpiresAt: Date;
  dueDate?: Date;
  notes?: string;
};

type InvoiceInput = TaxSnapshotInput & {
  planId: string;
  billingCycle: BillingCycle;
  pricingType: SubscriptionPricingType;
  licensedFactoryCount: number;
  customMonthlyPrice?: string;
  customYearlyPrice?: string;
};

type FactoryInvoiceInput = Omit<TaxSnapshotInput, "discountAmount"> & {
  newFactoryCount: number;
};

const decimal = (value: string) => new Prisma.Decimal(value);
const currentStatuses = ["PENDING", "TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"] as const;

function assertTaxSnapshot(input: TaxSnapshotInput) {
  if (!input.customerName.trim() || !input.placeOfSupply.trim() || !input.sacCode.trim()) {
    throw new Error("Customer name, explicit place of supply, and SAC code are required");
  }
  if (!input.sellerDetailsSnapshot || Object.keys(input.sellerDetailsSnapshot).length === 0) {
    throw new Error("Seller tax details must be provided for the invoice snapshot");
  }
  const sellerGstin = input.sellerDetailsSnapshot.gstin;
  if (input.taxRegistrationStatus === "REGISTERED" && (typeof sellerGstin !== "string" || !sellerGstin.trim())) {
    throw new Error("Registered seller GSTIN is required in the seller snapshot");
  }
  if (input.taxRegistrationStatus === "UNREGISTERED" && sellerGstin) {
    throw new Error("Unregistered seller cannot include a GSTIN");
  }
  const taxRate = decimal(input.gstRate);
  if (taxRate.greaterThan(100)) throw new Error("GST rate cannot exceed 100 percent");
  if (input.taxRegistrationStatus === "UNREGISTERED" && !taxRate.isZero()) {
    throw new Error("Unregistered seller tax rate must be zero");
  }
  if (input.supplyType === "ZERO_RATED" && !taxRate.isZero()) {
    throw new Error("Zero-rated supply must use a zero GST rate");
  }
  if (input.quoteExpiresAt <= new Date()) throw new Error("Invoice quote expiry must be in the future");
  if (input.dueDate && input.dueDate < new Date()) throw new Error("Invoice due date cannot be in the past");
}

function createTaxData(input: TaxSnapshotInput, subtotal: Prisma.Decimal) {
  assertTaxSnapshot(input);
  const tax = calculateInvoiceTax({
    subtotal,
    discountAmount: decimal(input.discountAmount),
    gstRatePercent: decimal(input.gstRate),
    supply: input.supplyType,
  });
  return {
    ...tax,
    customerName: input.customerName.trim(),
    customerGstin: input.customerGstin?.trim() || null,
    billingAddress: input.billingAddress?.trim() || null,
    placeOfSupply: input.placeOfSupply.trim(),
    sacCode: input.sacCode.trim(),
    sellerDetailsSnapshot: {
      ...input.sellerDetailsSnapshot,
      taxRegistrationStatus: input.taxRegistrationStatus,
      gstRate: input.gstRate,
      supplyType: input.supplyType,
    } as Prisma.InputJsonValue,
    dueDate: input.dueDate,
    quoteExpiresAt: input.quoteExpiresAt,
    notes: input.notes,
  };
}

async function writeInvoice(
  tx: Prisma.TransactionClient,
  input: {
    subscriptionId: string;
    planId: string;
    type: SubscriptionInvoiceType;
    cycle: BillingCycle;
    pricingType: SubscriptionPricingType;
    planName: string;
    features: Prisma.JsonValue | null;
    previousFactoryCount: number | null;
    factoryCount: number;
    unitPrice: Prisma.Decimal;
    customMonthlyPrice?: Prisma.Decimal | null;
    customYearlyPrice?: Prisma.Decimal | null;
    periodStart: Date;
    periodEnd: Date;
    effectiveAt: Date;
    subtotal: Prisma.Decimal;
    taxInput: TaxSnapshotInput;
    currency: string;
    platformActorId: string;
  },
) {
  const tax = createTaxData(input.taxInput, input.subtotal);
  if (tax.totalAmount.lessThanOrEqualTo(0)) {
    throw new Error("Invoice total must be greater than zero; full discounts are not supported");
  }
  const invoice = await tx.subscriptionInvoice.create({
    data: {
      quoteNumber: `SIQ-${randomUUID()}`,
      subscriptionId: input.subscriptionId,
      planId: input.planId,
      type: input.type,
      status: "PENDING",
      billingCycle: input.cycle,
      pricingType: input.pricingType,
      planNameSnapshot: input.planName,
      featuresSnapshot: input.features ?? {},
      previousFactoryCount: input.previousFactoryCount,
      newFactoryCount: input.factoryCount,
      unitPrice: input.unitPrice,
      customMonthlyPrice: input.customMonthlyPrice ?? null,
      customYearlyPrice: input.customYearlyPrice ?? null,
      billingPeriodStart: input.periodStart,
      billingPeriodEnd: input.periodEnd,
      effectiveAt: input.effectiveAt,
      quoteExpiresAt: tax.quoteExpiresAt,
      subtotal: tax.subtotal,
      discountAmount: tax.discountAmount,
      taxableAmount: tax.taxableAmount,
      gstRate: tax.gstRate,
      cgstAmount: tax.cgstAmount,
      sgstAmount: tax.sgstAmount,
      igstAmount: tax.igstAmount,
      totalTaxAmount: tax.totalTaxAmount,
      totalAmount: tax.totalAmount,
      currency: input.currency,
      customerName: tax.customerName,
      customerGstin: tax.customerGstin,
      billingAddress: tax.billingAddress,
      placeOfSupply: tax.placeOfSupply,
      sacCode: tax.sacCode,
      sellerDetailsSnapshot: tax.sellerDetailsSnapshot,
      dueDate: tax.dueDate,
      notes: tax.notes,
    },
  });
  await tx.subscriptionActivityLog.create({
    data: {
      subscriptionId: input.subscriptionId,
      platformActorId: input.platformActorId,
      type: "INVOICE_CREATED",
      description: `${input.type.toLowerCase()} quotation created`,
      newData: { invoiceId: invoice.id, status: invoice.status, totalAmount: invoice.totalAmount.toString(), currency: invoice.currency, effectiveAt: invoice.effectiveAt.toISOString() },
    },
  });
  return invoice;
}

async function activePlan(tx: Prisma.TransactionClient, planId: string) {
  const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
  if (!plan?.isActive) throw new Error("An active subscription plan is required");
  return plan;
}

async function assertNoConflictingInvoice(tx: Prisma.TransactionClient, companyId: string) {
  const invoice = await tx.subscriptionInvoice.findFirst({
    where: {
      subscription: { companyId },
      OR: [
        { status: "PENDING" },
        { status: "PAID", appliedAt: null },
      ],
    },
    select: { id: true, status: true },
  });
  if (invoice) throw new Error(`A ${invoice.status.toLowerCase()} invoice already has an unapplied entitlement for this company`);
}

export async function createActivationInvoice(companyId: string, input: InvoiceInput, platformActorId: string) {
  return runSerializable(async (tx) => {
    const [company, plan, current] = await Promise.all([
      tx.company.findUnique({ where: { id: companyId }, select: { id: true, name: true, isActive: true } }),
      activePlan(tx, input.planId),
      tx.companySubscription.findFirst({ where: { companyId, status: { in: [...currentStatuses] } }, orderBy: { createdAt: "desc" } }),
    ]);
    if (!company) throw new Error("Company not found");
    if (!company.isActive) throw new Error("An active company is required for activation");
    if (current && current.status !== "TRIAL") throw new Error("A current paid subscription exists; create a renewal invoice");
    await assertNoConflictingInvoice(tx, companyId);
    const activeFactories = await tx.factory.count({ where: { companyId, isActive: true } });
    capacity(plan.code,input.licensedFactoryCount,activeFactories);
    if(plan.code===companyPlan)await checkOpenWork(tx,companyId);
    if(plan.code==="ENTERPRISE"&&input.pricingType!=="CUSTOM")throw Error("Enterprise requires negotiated pricing");
    const unitPrice = resolveUnitPrice({ pricingType: input.pricingType, plan, billingCycle: input.billingCycle, customMonthlyPrice: input.customMonthlyPrice ? decimal(input.customMonthlyPrice) : null, customYearlyPrice: input.customYearlyPrice ? decimal(input.customYearlyPrice) : null });
    const subtotal = planAmount(plan.code,unitPrice,input.licensedFactoryCount);
    const now = new Date();
    const periodEnd = addBillingPeriod(now, input.billingCycle);
    const subscription = current ?? await tx.companySubscription.create({
      data: {
        companyId,
        planId: plan.id,
        status: "PENDING",
        billingCycle: input.billingCycle,
        pricingType: input.pricingType,
        licensedFactoryCount: input.licensedFactoryCount,
        planNameSnapshot: plan.name,
        unitPriceSnapshot: unitPrice,
        totalAmountSnapshot: subtotal,
        customMonthlyPrice: input.customMonthlyPrice ? decimal(input.customMonthlyPrice) : null,
        customYearlyPrice: input.customYearlyPrice ? decimal(input.customYearlyPrice) : null,
        currency: plan.currency,
        featuresSnapshot: plan.features ?? {},
      },
    });
    const invoice = await writeInvoice(tx, {
      subscriptionId: subscription.id,
      planId: plan.id,
      type: "ACTIVATION",
      cycle: input.billingCycle,
      pricingType: input.pricingType,
      planName: plan.name,
      features: plan.features,
      previousFactoryCount: current?.licensedFactoryCount ?? null,
      factoryCount: input.licensedFactoryCount,
      unitPrice,
      customMonthlyPrice: input.customMonthlyPrice ? decimal(input.customMonthlyPrice) : null,
      customYearlyPrice: input.customYearlyPrice ? decimal(input.customYearlyPrice) : null,
      periodStart: now,
      periodEnd,
      effectiveAt: now,
      subtotal,
      taxInput: input,
      currency: plan.currency,
      platformActorId,
    });
    return { subscription, invoice };
  });
}

export async function createRenewalInvoice(subscriptionId: string, input: InvoiceInput, platformActorId: string) {
  return runSerializable(async (tx) => {
    const subscription = await tx.companySubscription.findUnique({ where: { id: subscriptionId }, include: { company: { select: { name: true } } } });
    if (!subscription) throw new Error("Subscription not found");
    if (!["TRIAL", "ACTIVE", "PAST_DUE", "EXPIRED", "CANCELLED"].includes(subscription.status)) throw new Error("Subscription cannot be renewed in its current state");
    await assertNoConflictingInvoice(tx, subscription.companyId);
    const plan = await activePlan(tx, input.planId);
    const activeFactories = await tx.factory.count({ where: { companyId: subscription.companyId, isActive: true } });
    capacity(plan.code,input.licensedFactoryCount,activeFactories);
    if(plan.code===companyPlan)await checkOpenWork(tx,subscription.companyId);
    if(plan.code==="ENTERPRISE"&&input.pricingType!=="CUSTOM")throw Error("Enterprise requires negotiated pricing");
    const unitPrice = resolveUnitPrice({ pricingType: input.pricingType, plan, billingCycle: input.billingCycle, customMonthlyPrice: input.customMonthlyPrice ? decimal(input.customMonthlyPrice) : null, customYearlyPrice: input.customYearlyPrice ? decimal(input.customYearlyPrice) : null });
    const subtotal = planAmount(plan.code,unitPrice,input.licensedFactoryCount);
    const now = new Date();
    const startsAtNextTerm = !!subscription.endDate && (
      subscription.endDate > now ||
      (subscription.status === "PAST_DUE" && !!subscription.gracePeriodEndAt && subscription.gracePeriodEndAt > now)
    );
    const periodStart = startsAtNextTerm ? subscription.endDate! : now;
    const invoice = await writeInvoice(tx, {
      subscriptionId,
      planId: plan.id,
      type: "RENEWAL",
      cycle: input.billingCycle,
      pricingType: input.pricingType,
      planName: plan.name,
      features: plan.features,
      previousFactoryCount: subscription.licensedFactoryCount,
      factoryCount: input.licensedFactoryCount,
      unitPrice,
      customMonthlyPrice: input.customMonthlyPrice ? decimal(input.customMonthlyPrice) : null,
      customYearlyPrice: input.customYearlyPrice ? decimal(input.customYearlyPrice) : null,
      periodStart,
      periodEnd: addBillingPeriod(periodStart, input.billingCycle),
      effectiveAt: periodStart,
      subtotal,
      taxInput: input,
      currency: plan.currency,
      platformActorId,
    });
    return { subscription, invoice };
  });
}

export async function createFactoryUpgradeInvoice(subscriptionId: string, input: FactoryInvoiceInput, platformActorId: string) {
  return runSerializable(async (tx) => {
    const subscription = await tx.companySubscription.findUnique({ where: { id: subscriptionId }, include: { plan: true, company: { select: { name: true } } } });
    if (!subscription) throw new Error("Subscription not found");
    if (subscription.status !== "ACTIVE") throw new Error("Factory upgrades require an active paid subscription");
    await assertNoConflictingInvoice(tx, subscription.companyId);
    const now = new Date();
    const periodStart = subscription.currentPeriodStart ?? subscription.startDate;
    const periodEnd = subscription.currentPeriodEnd ?? subscription.endDate;
    if (!periodStart || !periodEnd || periodEnd <= now) throw new Error("Factory upgrade requires a current paid billing period");
    capacity(subscription.plan.code,input.newFactoryCount);
    if (input.newFactoryCount <= subscription.licensedFactoryCount) throw new Error("Factory upgrade quantity must exceed the current licensed quantity");
    const activeFactories = await tx.factory.count({ where: { companyId: subscription.companyId, isActive: true } });
    if (input.newFactoryCount < activeFactories) throw new Error("New license quantity cannot be below active factory count");
    const subtotal = calculateFactoryUpgradeProration({ unitPrice: subscription.unitPriceSnapshot, billingCycle: subscription.billingCycle, periodStart, periodEnd, effectiveAt: now, addedFactoryCount: input.newFactoryCount - subscription.licensedFactoryCount });
    const taxInput: TaxSnapshotInput = { ...input, discountAmount: "0" };
    const invoice = await writeInvoice(tx, {
      subscriptionId,
      planId: subscription.planId,
      type: "FACTORY_UPGRADE",
      cycle: subscription.billingCycle,
      pricingType: subscription.pricingType,
      planName: subscription.planNameSnapshot,
      features: subscription.featuresSnapshot,
      previousFactoryCount: subscription.licensedFactoryCount,
      factoryCount: input.newFactoryCount,
      unitPrice: subscription.unitPriceSnapshot,
      customMonthlyPrice: subscription.customMonthlyPrice,
      customYearlyPrice: subscription.customYearlyPrice,
      periodStart,
      periodEnd,
      effectiveAt: now,
      subtotal,
      taxInput,
      currency: subscription.currency,
      platformActorId,
    });
    return { subscription, invoice };
  });
}

export async function cancelPendingInvoice(invoiceId: string, platformActorId: string) {
  return runSerializable(async (tx) => {
    const invoice = await tx.subscriptionInvoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new Error("Invoice not found");
    if (invoice.status !== "PENDING") throw new Error("Only pending invoices can be cancelled");
    const now = new Date();
    const changed = await tx.subscriptionInvoice.updateMany({
      where: { id: invoice.id, status: "PENDING" },
      data: { status: "CANCELLED", cancelledAt: now },
    });
    if (changed.count !== 1) throw new Error("Invoice status changed concurrently");
    await tx.subscriptionPayment.updateMany({
      where: { invoiceId: invoice.id, status: { in: ["PENDING", "PROCESSING"] } },
      data: { status: "CANCELLED" },
    });
    await tx.companySubscription.updateMany({
      where: { id: invoice.subscriptionId, status: "PENDING" },
      data: { status: "EXPIRED" },
    });
    await tx.subscriptionActivityLog.create({
      data: {
        subscriptionId: invoice.subscriptionId,
        platformActorId,
        type: "INVOICE_CANCELLED",
        description: "Pending invoice cancelled",
        previousData: { status: "PENDING" },
        newData: { status: "CANCELLED" },
        metadata: { invoiceId: invoice.id },
      },
    });
    return tx.subscriptionInvoice.findUniqueOrThrow({ where: { id: invoice.id } });
  });
}

export async function expirePendingInvoiceQuotes(now = new Date()) {
  const expired = await prisma.subscriptionInvoice.findMany({
    where: { status: "PENDING", quoteExpiresAt: { lte: now } },
    select: { id: true, subscriptionId: true },
    orderBy: { quoteExpiresAt: "asc" },
    take: 100,
  });
  let voided = 0;
  for (const invoice of expired) {
    await prisma.$transaction(async (tx) => {
      const result = await tx.subscriptionInvoice.updateMany({
        where: { id: invoice.id, status: "PENDING", quoteExpiresAt: { lte: now } },
        data: { status: "VOID", cancelledAt: now },
      });
      if (result.count !== 1) return;
      await tx.subscriptionPayment.updateMany({
        where: { invoiceId: invoice.id, status: { in: ["PENDING", "PROCESSING"] } },
        data: { status: "CANCELLED" },
      });
      const pendingInvoices = await tx.subscriptionInvoice.count({
        where: { subscriptionId: invoice.subscriptionId, status: "PENDING", id: { not: invoice.id } },
      });
      if (pendingInvoices === 0) {
        await tx.companySubscription.updateMany({
          where: { id: invoice.subscriptionId, status: "PENDING" },
          data: { status: "EXPIRED" },
        });
      }
      await tx.subscriptionActivityLog.create({
        data: {
          subscriptionId: invoice.subscriptionId,
          type: "INVOICE_CANCELLED",
          description: "Unpaid invoice quote expired",
          previousData: { status: "PENDING" },
          newData: { status: "VOID" },
          metadata: { invoiceId: invoice.id, systemGenerated: true },
        },
      });
      voided += 1;
    });
  }
  return { considered: expired.length, voided };
}
