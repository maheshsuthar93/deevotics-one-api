import { capacity,companyPlan,checkOpenWork,trialCapacity,catalogFeatures,effectiveFeatures } from "./plan-policy.js";
import { SubscriptionPaymentStatus, SubscriptionInvoiceStatus, BillingCycle, Prisma, SubscriptionActivityType, SubscriptionStatus } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";
import { applyDuePaidInvoiceEntitlements } from "./subscription-entitlement.service.js";
import { runSerializable } from "./serializable-transaction.js";
import type { ManualPaymentMethod } from "./subscription.validation.js";
import {
  calculateSubscriptionTotal,
  gracePeriodEnd,
  renewalDates,
  subscriptionAllowsOperationalWrite,
  effectiveSubscriptionStatus,
  effectiveFactoryLimit,
} from "./subscription.utils.js";

const currentStatuses: SubscriptionStatus[] = ["PENDING", "TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELLED"];
function fail(message: string): never { throw new Error(message); }
const days = (date: Date, count: number) => new Date(date.getTime() + count * 86400000);
const priceFor = (plan: { monthlyPricePerFactory: Prisma.Decimal; yearlyPricePerFactory: Prisma.Decimal }, cycle: BillingCycle) => cycle === "MONTHLY" ? plan.monthlyPricePerFactory : plan.yearlyPricePerFactory;

async function recordActivity(
  tx: Prisma.TransactionClient,
  input: {
    subscriptionId: string;
    type: SubscriptionActivityType;
    platformActorId?: string;
    description?: string;
    previousData?: Prisma.InputJsonValue;
    newData?: Prisma.InputJsonValue;
    metadata?: Prisma.InputJsonValue;
  },
) {
  return tx.subscriptionActivityLog.create({ data: input });
}

export const createTrial = async (companyId: string, planId: string, platformActorId?: string) => runSerializable(async tx => {
  const [company, plan, current, history] = await Promise.all([
    tx.company.findUnique({ where: { id: companyId }, select: { id: true, isActive: true } }),
    tx.subscriptionPlan.findUnique({ where: { id: planId } }),
    tx.companySubscription.findFirst({ where: { companyId, status: { in: currentStatuses } } }),
    tx.companySubscription.count({ where: { companyId, trialStartAt: { not: null } } }),
  ]);
  if (!company) fail("Company not found");
  if (!company.isActive) fail("An active company is required for a subscription trial");
  if (!plan?.isActive) fail("An active subscription plan is required");
  if (current) fail("Company already has a current subscription");
  const pendingActivation = await tx.subscriptionPayment.count({
    where: {
      status: "PENDING",
      subscription: { companyId, status: "EXPIRED" },
    },
  });
  if (pendingActivation > 0) fail("A paid activation is already pending for this company");
  if (history) fail("Company has already used its free trial");
  const activeFactoryCount = await tx.factory.count({
    where: { companyId, isActive: true },
  });
  const trialCount=trialCapacity(plan.code,activeFactoryCount);
  if(plan.code===companyPlan)await checkOpenWork(tx,companyId);
  const now = new Date();
  const unit = priceFor(plan, "MONTHLY");
  const subscription = await tx.companySubscription.create({ data: {
    companyId, planId, status: "TRIAL", billingCycle: "MONTHLY", licensedFactoryCount: trialCount,
    planNameSnapshot: plan.name, unitPriceSnapshot: unit, totalAmountSnapshot: new Prisma.Decimal(0),
    currency: plan.currency, featuresSnapshot: plan.features ?? {},
    trialStartAt: now, trialEndAt: days(now, 7),
  }, include: { plan: true } });
  await recordActivity(tx, {
    subscriptionId: subscription.id,
    type: "TRIAL_CREATED",
    platformActorId,
    description: "Seven-day trial created by Super Admin",
    newData: { status: "TRIAL", trialStartAt: now.toISOString(), trialEndAt: subscription.trialEndAt!.toISOString() },
  });
  return subscription;
});

export const createPaidRequest = async (
  companyId: string,
  input: {
    planId: string;
    billingCycle: BillingCycle;
    licensedFactoryCount: number;
    paymentMethod: ManualPaymentMethod;
    transactionReference?: string;
    paymentDate?: Date;
    receiptUrl?: string;
    invoiceNumber?: string;
    notes?: string;
  },
  allowExistingCurrent = false,
  platformActorId?: string,
) => prisma.$transaction(async tx => {
  const plan = await tx.subscriptionPlan.findUnique({ where: { id: input.planId } });
  if (!plan?.isActive) fail("An active subscription plan is required");
  if (!await tx.company.findUnique({ where: { id: companyId }, select: { id: true } })) fail("Company not found");
  const current = await tx.companySubscription.findFirst({ where: { companyId, status: { in: currentStatuses } } });
  if (current && !allowExistingCurrent) fail("A current subscription already exists; submit a renewal for it");
  if (!current && !allowExistingCurrent) {
    const pendingActivation = await tx.subscriptionPayment.count({
      where: {
        status: "PENDING",
        subscription: { companyId, status: "EXPIRED" },
      },
    });
    if (pendingActivation > 0) fail("A paid activation is already pending for this company");
  }
  if (current && allowExistingCurrent) {
    const pending = await tx.subscriptionPayment.count({
      where: { subscriptionId: current.id, status: "PENDING" },
    });
    if (pending > 0) fail("A pending payment already exists for this subscription");
  }
  if (input.licensedFactoryCount < 1) fail("Licensed factory count must be at least one");
  const factoryCount = await tx.factory.count({ where: { companyId, isActive: true } });
  if (input.licensedFactoryCount < factoryCount) fail(`Licensed factory count cannot be less than ${factoryCount} active factories`);
  const trialUpgrade = current && allowExistingCurrent && current.status === "TRIAL";
  const cycle = current && allowExistingCurrent ? current.billingCycle : input.billingCycle;
  const quantity = current && allowExistingCurrent ? current.licensedFactoryCount : input.licensedFactoryCount;
  const unit = trialUpgrade ? priceFor(plan, cycle) : current && allowExistingCurrent ? current.unitPriceSnapshot : priceFor(plan, cycle);
  const total = trialUpgrade ? calculateSubscriptionTotal(unit, quantity) : current && allowExistingCurrent ? current.totalAmountSnapshot : calculateSubscriptionTotal(unit, quantity);
  const currency = trialUpgrade ? plan.currency : current && allowExistingCurrent ? current.currency : plan.currency;
  const subscription = trialUpgrade
    ? await tx.companySubscription.update({ where: { id: current.id }, data: { planId: plan.id, billingCycle: cycle, licensedFactoryCount: quantity, planNameSnapshot: plan.name, unitPriceSnapshot: unit, totalAmountSnapshot: total, currency, featuresSnapshot: plan.features ?? {} } })
    : current && allowExistingCurrent
      ? current
      : await tx.companySubscription.create({ data: { companyId, planId: plan.id, status: "EXPIRED", billingCycle: cycle, licensedFactoryCount: quantity, planNameSnapshot: plan.name, unitPriceSnapshot: unit, totalAmountSnapshot: total, currency, featuresSnapshot: plan.features ?? {} } });
  const payment = await tx.subscriptionPayment.create({ data: { subscriptionId: subscription.id, amount: total, currency, paymentMethod: input.paymentMethod, transactionReference: input.transactionReference, paymentDate: input.paymentDate, receiptUrl: input.receiptUrl, invoiceNumber: input.invoiceNumber, notes: input.notes } });
  await recordActivity(tx, {
    subscriptionId: subscription.id,
    type: "PAYMENT_RECORDED",
    platformActorId,
    description: "Manual payment submitted for verification",
    newData: { paymentId: payment.id, amount: payment.amount.toString(), currency: payment.currency, status: payment.status },
  });
  return { subscription, payment };
}, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

export const verifyPayment = async (
  paymentId: string,
  userId: string,
) => prisma.$transaction(async tx => {
  const payment = await tx.subscriptionPayment.findUnique({ where: { id: paymentId }, include: { subscription: { include: { plan: true } } } });
  if (!payment) fail("Payment not found");
  if (payment.status !== "PENDING") fail("Only pending payments can be verified");
  const sub = payment.subscription;
  const now = new Date();
  if (!payment.amount.equals(sub.totalAmountSnapshot) || payment.currency !== sub.currency) fail("Payment amount or currency does not match the subscription");
  const otherCurrentSubscription = await tx.companySubscription.findFirst({
    where: {
      companyId: sub.companyId,
      id: { not: sub.id },
      status: { in: currentStatuses },
    },
    select: { id: true },
  });
  if (otherCurrentSubscription) fail("Company already has another current subscription");
  const renewal = renewalDates(sub, sub.billingCycle, now);
  const claimed = await tx.subscriptionPayment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "VERIFIED", verifiedAt: now, platformVerifierId: userId } });
  if (claimed.count !== 1) fail("Payment was already processed");
  const updated = await tx.companySubscription.update({ where: { id: sub.id }, data: { status: "ACTIVE", startDate: renewal.startDate, endDate: renewal.endDate, activatedAt: sub.activatedAt ?? now, gracePeriodEndAt: null, suspendedAt: null } });
  await recordActivity(tx, {
    subscriptionId: sub.id,
    type: sub.activatedAt ? "RENEWED" : "ACTIVATED",
    platformActorId: userId,
    description: sub.activatedAt ? "Payment verified and subscription renewed" : "Payment verified and subscription activated",
    previousData: { status: sub.status, endDate: sub.endDate?.toISOString() ?? null },
    newData: { status: updated.status, startDate: updated.startDate?.toISOString() ?? null, endDate: updated.endDate?.toISOString() ?? null },
    metadata: { paymentId: payment.id },
  });
  await recordActivity(tx, {
    subscriptionId: sub.id,
    type: "PAYMENT_VERIFIED",
    platformActorId: userId,
    description: "Manual payment verified by Super Admin",
    newData: { paymentId: payment.id, amount: payment.amount.toString(), currency: payment.currency },
  });
  return { payment: { ...payment, status: "VERIFIED", verifiedAt: now, platformVerifierId: userId }, subscription: updated };
}, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

export const processExpiry = async () => {
  const now = new Date();
  const trials = await prisma.companySubscription.findMany({ where: { status: "TRIAL", trialEndAt: { lte: now } }, select: { id: true } });
  let trialCount = 0;
  for (const subscription of trials) {
    await prisma.$transaction(async (tx) => {
      const changed = await tx.companySubscription.updateMany({ where: { id: subscription.id, status: "TRIAL" }, data: { status: "EXPIRED" } });
      if (changed.count === 1) {
        await recordActivity(tx, { subscriptionId: subscription.id, type: "TRIAL_EXPIRED", description: "Trial expired", newData: { status: "EXPIRED" } });
        trialCount += 1;
      }
    });
  }
  const expiring = await prisma.companySubscription.findMany({ where: { status: "ACTIVE", endDate: { lte: now } }, select: { id: true, endDate: true } });
  let pastDueCount = 0;
  for (const sub of expiring) {
    await prisma.$transaction(async (tx) => {
      const result = await tx.companySubscription.updateMany({ where: { id: sub.id, status: "ACTIVE" }, data: { status: "PAST_DUE", gracePeriodEndAt: gracePeriodEnd(sub.endDate ?? now) } });
      if (result.count === 1) {
        await recordActivity(tx, { subscriptionId: sub.id, type: "PAST_DUE", description: "Paid period ended; seven-day grace period started", newData: { status: "PAST_DUE", gracePeriodEndAt: gracePeriodEnd(sub.endDate ?? now).toISOString() } });
        pastDueCount += 1;
      }
    });
  }
  const expiredRows = await prisma.companySubscription.findMany({
    where: {
      OR: [
        { status: "PAST_DUE", gracePeriodEndAt: { lte: now } },
        { status: "CANCELLED", endDate: { lte: now } },
        { status: "SUSPENDED", OR: [
          { trialEndAt: { lte: now }, startDate: null },
          { gracePeriodEndAt: { lte: now } },
          { endDate: { lte: new Date(now.getTime() - 7 * 86400000) } },
        ] },
      ],
    },
    select: { id: true, status: true },
  });
  let expiredCount = 0;
  for (const subscription of expiredRows) {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.companySubscription.updateMany({ where: { id: subscription.id, status: subscription.status }, data: { status: "EXPIRED" } });
      if (updated.count === 1) {
        await recordActivity(tx, { subscriptionId: subscription.id, type: "EXPIRED", description: "Subscription entitlement expired", previousData: { status: subscription.status }, newData: { status: "EXPIRED" } });
        expiredCount += 1;
      }
    });
  }
  return { trials: trialCount, pastDue: pastDueCount, expired: expiredCount };
};

export type SubscriptionReminderKind =
  | "TRIAL_ENDING_3_DAYS"
  | "TRIAL_ENDING_1_DAY"
  | "SUBSCRIPTION_ENDING_7_DAYS"
  | "SUBSCRIPTION_ENDING_3_DAYS"
  | "GRACE_PERIOD_ENDING_3_DAYS"
  | "GRACE_PERIOD_ENDING_1_DAY"
  | "SUBSCRIPTION_EXPIRED";

export type SubscriptionReminderEvent = {
  id: string;
  subscriptionId: string;
  type: SubscriptionReminderKind;
  scheduledFor: Date;
};

/** Implement this interface to deliver queued reminders through the configured notification provider. */
export interface SubscriptionReminderNotifier {
  enqueue(reminders: SubscriptionReminderEvent[]): Promise<void>;
}

function reminderDate(expiry: Date, daysBefore: number) {
  return new Date(expiry.getTime() - daysBefore * 86400000);
}

/** Writes idempotent reminder events into the append-only activity log. */
export const generateSubscriptionReminders = async () => {
  const now = new Date();
  const subscriptions = await prisma.companySubscription.findMany({
    where: {
      OR: [
        { status: "TRIAL", trialEndAt: { gt: now } },
        { status: "ACTIVE", endDate: { gt: now } },
        { status: "PAST_DUE", gracePeriodEndAt: { gt: now } },
        { status: "EXPIRED", OR: [{ trialEndAt: { not: null } }, { endDate: { not: null } }] },
      ],
    },
    select: { id: true, status: true, trialEndAt: true, endDate: true, gracePeriodEndAt: true },
  });

  const candidates: SubscriptionReminderEvent[] = [];
  for (const subscription of subscriptions) {
    const reminderTimes: Array<{ type: SubscriptionReminderKind; date: Date }> = [];
    if (subscription.status === "TRIAL" && subscription.trialEndAt) {
      reminderTimes.push(
        { type: "TRIAL_ENDING_3_DAYS", date: reminderDate(subscription.trialEndAt, 3) },
        { type: "TRIAL_ENDING_1_DAY", date: reminderDate(subscription.trialEndAt, 1) },
      );
    } else if (subscription.status === "ACTIVE" && subscription.endDate) {
      reminderTimes.push(
        { type: "SUBSCRIPTION_ENDING_7_DAYS", date: reminderDate(subscription.endDate, 7) },
        { type: "SUBSCRIPTION_ENDING_3_DAYS", date: reminderDate(subscription.endDate, 3) },
      );
    } else if (subscription.status === "PAST_DUE" && subscription.gracePeriodEndAt) {
      reminderTimes.push(
        { type: "GRACE_PERIOD_ENDING_3_DAYS", date: reminderDate(subscription.gracePeriodEndAt, 3) },
        { type: "GRACE_PERIOD_ENDING_1_DAY", date: reminderDate(subscription.gracePeriodEndAt, 1) },
      );
    } else if (subscription.status === "EXPIRED") {
      const expiredAt = subscription.trialEndAt ?? subscription.endDate;
      if (expiredAt) reminderTimes.push({ type: "SUBSCRIPTION_EXPIRED", date: expiredAt });
    }

    for (const reminder of reminderTimes) {
      if (reminder.date > now || reminder.type === "SUBSCRIPTION_EXPIRED") {
        const key = `${subscription.id}:${reminder.type}:${reminder.date.toISOString()}`;
        candidates.push({
          id: key,
          subscriptionId: subscription.id,
          type: reminder.type,
          scheduledFor: reminder.date,
        });
      }
    }
  }

  const result = await prisma.subscriptionActivityLog.createMany({
    data: candidates.map((reminder) => ({
      subscriptionId: reminder.subscriptionId,
      type: "REMINDER_QUEUED" as const,
      description: "Subscription reminder queued",
      eventKey: `${reminder.id}:queued`,
      reminderKey: reminder.id,
      reminderKind: reminder.type,
      reminderScheduledFor: reminder.scheduledFor,
      metadata: { reminderType: reminder.type, scheduledFor: reminder.scheduledFor.toISOString() },
    })),
    skipDuplicates: true,
  });

  return { considered: candidates.length, created: result.count };
};

async function claimReminder(reminder: SubscriptionReminderEvent, now: Date) {
  return runSerializable(async (tx) => {
    const sent = await tx.subscriptionActivityLog.findFirst({
      where: { reminderKey: reminder.id, type: "REMINDER_SENT" },
      select: { id: true },
    });
    if (sent) return null;
    const latestState = await tx.subscriptionActivityLog.findFirst({
      where: { reminderKey: reminder.id, type: { in: ["REMINDER_CLAIMED", "REMINDER_FAILED"] } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { type: true, reminderLeaseExpiresAt: true },
    });
    if (latestState?.type === "REMINDER_CLAIMED" &&
      latestState.reminderLeaseExpiresAt && latestState.reminderLeaseExpiresAt > now) {
      return null;
    }
    const attempt = await tx.subscriptionActivityLog.count({
      where: { reminderKey: reminder.id, type: "REMINDER_CLAIMED" },
    }) + 1;
    await tx.subscriptionActivityLog.create({
      data: {
        subscriptionId: reminder.subscriptionId,
        type: "REMINDER_CLAIMED",
        description: "Subscription reminder claimed for delivery",
        eventKey: `${reminder.id}:claim:${attempt}`,
        reminderKey: reminder.id,
        reminderKind: reminder.type,
        reminderScheduledFor: reminder.scheduledFor,
        reminderLeaseExpiresAt: new Date(now.getTime() + 5 * 60 * 1000),
        metadata: { attempt },
      },
    });
    return attempt;
  });
}

async function recordReminderResult(
  reminders: SubscriptionReminderEvent[],
  status: "REMINDER_SENT" | "REMINDER_FAILED",
  attemptByKey: Map<string, number>,
  failure?: string,
) {
  await prisma.subscriptionActivityLog.createMany({
    data: reminders.map((reminder) => ({
      subscriptionId: reminder.subscriptionId,
      type: status,
      description: status === "REMINDER_SENT" ? "Subscription reminder delivered" : "Subscription reminder delivery failed",
      eventKey: status === "REMINDER_SENT" ? `${reminder.id}:sent` : `${reminder.id}:failed:${attemptByKey.get(reminder.id)}`,
      reminderKey: reminder.id,
      reminderKind: reminder.type,
      reminderScheduledFor: reminder.scheduledFor,
      metadata: status === "REMINDER_SENT"
        ? { idempotencyKey: reminder.id }
        : { attempt: attemptByKey.get(reminder.id), error: failure },
    })),
    skipDuplicates: true,
  });
}

/** Dispatch due activity-log events; stable IDs let providers dedupe retries. */
export const dispatchDueSubscriptionReminders = async (
  notifier: SubscriptionReminderNotifier,
  limit = 100,
) => {
  const now = new Date();
  const queued = await prisma.subscriptionActivityLog.findMany({
    where: { type: "REMINDER_QUEUED", reminderScheduledFor: { lte: now } },
    select: { reminderKey: true, subscriptionId: true, reminderKind: true, reminderScheduledFor: true },
    orderBy: { reminderScheduledFor: "asc" },
    take: limit,
  });
  const candidates = queued.flatMap((row) => row.reminderKey && row.reminderKind && row.reminderScheduledFor
    ? [{ id: row.reminderKey, subscriptionId: row.subscriptionId, type: row.reminderKind as SubscriptionReminderKind, scheduledFor: row.reminderScheduledFor }]
    : []);
  const reminders: SubscriptionReminderEvent[] = [];
  const attemptByKey = new Map<string, number>();
  for (const candidate of candidates) {
    const attempt = await claimReminder(candidate, now);
    if (attempt !== null) {
      reminders.push(candidate);
      attemptByKey.set(candidate.id, attempt);
    }
  }
  if (reminders.length === 0) return { dispatched: 0 };

  try {
    await notifier.enqueue(reminders);
    await recordReminderResult(reminders, "REMINDER_SENT", attemptByKey);
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 1000) : "Delivery failed";
    await recordReminderResult(reminders, "REMINDER_FAILED", attemptByKey, reason);
    throw error;
  }

  return { dispatched: reminders.length };
};

export const changeSubscriptionPlan = async (subscriptionId: string, planId: string, platformActorId?: string) =>
  prisma.$transaction(async (tx) => {
    const [subscription, plan] = await Promise.all([
      tx.companySubscription.findUnique({ where: { id: subscriptionId } }),
      tx.subscriptionPlan.findUnique({ where: { id: planId } }),
    ]);
    if (!subscription) fail("Subscription not found");
    if (!["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"].includes(subscription.status)) {
      fail("Only a current subscription can be changed");
    }
    if (!plan?.isActive) fail("An active plan is required");

    const unitPrice = priceFor(plan, subscription.billingCycle);
    const updated = await tx.companySubscription.update({
      where: { id: subscription.id },
      data: {
        planId,
        planNameSnapshot: plan.name,
        unitPriceSnapshot: unitPrice,
        totalAmountSnapshot: calculateSubscriptionTotal(
          unitPrice,
          subscription.licensedFactoryCount,
        ),
        currency: plan.currency,
        featuresSnapshot: plan.features ?? {},
      },
    });
    await recordActivity(tx, { subscriptionId, type: "PLAN_CHANGED", platformActorId, description: "Subscription plan changed", previousData: { planId: subscription.planId, planName: subscription.planNameSnapshot }, newData: { planId: updated.planId, planName: updated.planNameSnapshot } });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

export const changeLicensedFactoryCount = async (
  subscriptionId: string,
  licensedFactoryCount: number,
  platformActorId?: string,
) => prisma.$transaction(async (tx) => {
  const subscription = await tx.companySubscription.findUnique({
    where: { id: subscriptionId },
  });
  if (!subscription) fail("Subscription not found");
  if (!["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"].includes(subscription.status)) {
    fail("Only a current subscription can be changed");
  }

  const [activeFactoryCount, plan] = await Promise.all([
    tx.factory.count({
      where: { companyId: subscription.companyId, isActive: true },
    }),
    tx.subscriptionPlan.findUnique({ where: { id: subscription.planId } }),
  ]);
  if (activeFactoryCount > licensedFactoryCount) {
    fail(`Cannot reduce below ${activeFactoryCount} active factories`);
  }
  if (!plan) fail("Subscription plan not found");

  const unitPrice = priceFor(plan, subscription.billingCycle);
  const updated = await tx.companySubscription.update({
    where: { id: subscription.id },
    data: {
      licensedFactoryCount,
      unitPriceSnapshot: unitPrice,
      totalAmountSnapshot: calculateSubscriptionTotal(unitPrice, licensedFactoryCount),
    },
  });
  await recordActivity(tx, { subscriptionId, type: "FACTORY_COUNT_CHANGED", platformActorId, description: "Licensed factory quantity changed", previousData: { licensedFactoryCount: subscription.licensedFactoryCount }, newData: { licensedFactoryCount } });
  return updated;
}, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

export const suspendSubscription = async (subscriptionId: string, platformActorId?: string) =>
  prisma.$transaction(async (tx) => {
    const subscription = await tx.companySubscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription) fail("Subscription not found");
    if (
      !["TRIAL", "ACTIVE", "PAST_DUE"].includes(subscription.status) ||
      !subscriptionAllowsOperationalWrite(subscription.status, subscription)
    ) {
      fail("Only valid current subscriptions can be suspended");
    }
    const unresolvedInvoice = await tx.subscriptionInvoice.findFirst({
      where: {
        subscriptionId,
        OR: [
          { status: "PENDING" },
          { status: "PAID", appliedAt: null },
        ],
      },
      select: { id: true },
    });
    if (unresolvedInvoice) {
      fail("Cancel pending quotations or apply/refund the paid invoice before suspending this subscription");
    }

    const result = await tx.companySubscription.updateMany({
      where: { id: subscriptionId, status: subscription.status },
      data: { status: "SUSPENDED", suspendedAt: new Date() },
    });
    if (result.count !== 1) fail("Subscription status changed; reload and try again");
    await recordActivity(tx, { subscriptionId, type: "SUSPENDED", platformActorId, description: "Subscription suspended by Super Admin", previousData: { status: subscription.status }, newData: { status: "SUSPENDED" } });
    return tx.companySubscription.findUniqueOrThrow({
      where: { id: subscriptionId },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

export const reactivateSubscription = async (subscriptionId: string, platformActorId?: string) =>
  prisma.$transaction(async (tx) => {
    const subscription = await tx.companySubscription.findUnique({
      where: { id: subscriptionId },
    });
    if (!subscription) fail("Subscription not found");
    if (subscription.status !== "SUSPENDED") {
      fail("Only suspended subscriptions can be reactivated");
    }
    const now = new Date();
    if (subscription.trialEndAt && subscription.trialEndAt <= now) {
      fail("Expired trial cannot be reactivated");
    }
    if (subscription.gracePeriodEndAt && subscription.gracePeriodEndAt <= now) {
      fail("Grace period has ended; subscription renewal is required");
    }
    if (
      !subscription.gracePeriodEndAt &&
      subscription.endDate &&
      subscription.endDate <= now
    ) {
      fail("Expired subscription requires renewal");
    }

    const status = subscription.gracePeriodEndAt
      ? "PAST_DUE"
      : subscription.trialEndAt
        ? "TRIAL"
        : "ACTIVE";
    const result = await tx.companySubscription.updateMany({
      where: { id: subscriptionId, status: "SUSPENDED" },
      data: { status, suspendedAt: null },
    });
    if (result.count !== 1) fail("Subscription status changed; reload and try again");
    await recordActivity(tx, { subscriptionId, type: "REACTIVATED", platformActorId, description: "Subscription reactivated by Super Admin", previousData: { status: "SUSPENDED" }, newData: { status } });
    return tx.companySubscription.findUniqueOrThrow({
      where: { id: subscriptionId },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

export const cancelSubscription = async (subscriptionId: string, platformActorId?: string) =>
  prisma.$transaction(async (tx) => {
    const subscription = await tx.companySubscription.findUnique({ where: { id: subscriptionId } });
    if (!subscription) fail("Subscription not found");
    if (!["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"].includes(subscription.status)) {
      fail("Only a current subscription can be cancelled");
    }
    const now = new Date();
    const targetStatus = subscription.status === "TRIAL" ? "EXPIRED" : "CANCELLED";
    const updated = await tx.companySubscription.updateMany({
      where: { id: subscription.id, status: subscription.status },
      data: { status: targetStatus, cancelledAt: now },
    });
    if (updated.count !== 1) fail("Subscription status changed; reload and try again");
    await recordActivity(tx, {
      subscriptionId,
      type: "CANCELLED",
      platformActorId,
      description: "Subscription cancelled; paid access remains through its current end date",
      previousData: { status: subscription.status },
      newData: { status: targetStatus, cancelledAt: now.toISOString() },
    });
    return tx.companySubscription.findUniqueOrThrow({ where: { id: subscriptionId } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

export async function companyAccess(companyId:string) {
  const {conflicts}=await applyDuePaidInvoiceEntitlements(new Date(),companyId);
  const sub=await prisma.companySubscription.findFirst({where:{companyId,status:{in:currentStatuses}},orderBy:{createdAt:"desc"}});
  const valid=!!sub && subscriptionAllowsOperationalWrite(sub.status,sub);
  const features=valid?effectiveFeatures(sub.featuresSnapshot,sub.licensedFactoryCount===0):{};
  return {valid,features,conflict:conflicts[0]??null};
}

export async function checkCompanySubscriptionAccess(companyId:string,action:string,feature?:string){
 const access=await companyAccess(companyId);
 if(!access.valid)throw Error("A valid subscription is required for "+action);
 if(feature && !access.features[feature])throw Error("Your subscription plan does not include "+feature);
 return access;
}

export async function enforceFactoryLicense(tx: Prisma.TransactionClient | typeof prisma, companyId: string, adding = 1) {
  const sub = await tx.companySubscription.findFirst({ where: { companyId, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "CANCELLED"] } }, orderBy: { createdAt: "desc" } });
  const now = new Date();
  const valid = sub && subscriptionAllowsOperationalWrite(sub.status, sub, now);
  if (!valid) fail("A valid subscription is required to activate a factory");
  const count = await tx.factory.count({ where: { companyId, isActive: true } });
  const scheduledReduction = await tx.subscriptionInvoice.findFirst({
    where: {
      subscriptionId: sub.id,
      type: "RENEWAL",
      newFactoryCount: { gt:0, lt: sub.licensedFactoryCount },
      OR: [
        { status: "PAID", appliedAt: null },
        {
          status: "PENDING",
          payments: { some: { status: { in: ["PENDING", "PROCESSING"] } } },
          OR: [
            { quoteExpiresAt: null },
            { quoteExpiresAt: { gt: now } },
          ],
        },
      ],
    },
    select: { newFactoryCount: true },
  });
  const factoryLimit = effectiveFactoryLimit(sub.licensedFactoryCount, scheduledReduction?.newFactoryCount);
  if (count + adding > factoryLimit) {
    fail(`Factory limit reached: ${count} active of ${factoryLimit} available under the current and scheduled renewal terms`);
  }
}

export const getCompanySummary = async (companyId: string) => {
  const subscription = await prisma.companySubscription.findFirst({ where: { companyId }, orderBy: { createdAt: "desc" }, include: { payments: { orderBy: { createdAt: "desc" } }, invoices: { include: { payments: { orderBy: { createdAt: "desc" } } }, orderBy: { createdAt: "desc" } }, plan: true } });
  const subscriptionHistory = await prisma.companySubscription.findMany({
    where: { companyId },
    orderBy: { createdAt: "desc" },
    include: { plan: true, invoices: { orderBy: { createdAt: "desc" } }, payments: { orderBy: { createdAt: "desc" } } },
  });
  const plans = await prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  const activeFactoryCount = subscription?.licensedFactoryCount ? await prisma.factory.count({ where: { companyId, isActive: true } }) : 0;
  if (!subscription) return { subscription: null, subscriptionHistory, activeFactoryCount, availableFactorySlots: 0, operationalAccessAllowed: false, plans };
  const now = new Date();
  const effectiveStatus = effectiveSubscriptionStatus(subscription.status, subscription, now);
  const operationalAccessAllowed = subscriptionAllowsOperationalWrite(subscription.status, subscription, now);
  const end = effectiveStatus === "TRIAL"
    ? subscription.trialEndAt
    : effectiveStatus === "PAST_DUE"
      ? subscription.gracePeriodEndAt ?? (subscription.endDate ? gracePeriodEnd(subscription.endDate) : null)
      : subscription.endDate;
  const effectiveSubscription = { ...subscription, status: effectiveStatus };
  return {
    subscription: effectiveSubscription,
    subscriptionHistory,
    activeFactoryCount,
    availableFactorySlots: operationalAccessAllowed
      ? Math.max(0, subscription.licensedFactoryCount - activeFactoryCount)
      : 0,
    operationalAccessAllowed,
    remainingDays: end ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86400000)) : null,
    latestPayment: subscription.payments[0] ?? null,
    plans,
  };
};

export const requestCompanyRenewal = async (
  companyId: string,
  performedById: string,
  input: { planId?: string; billingCycle?: BillingCycle; licensedFactoryCount?: number; notes?: string },
) => runSerializable(async (tx) => {
  const subscription = await tx.companySubscription.findFirst({
    where: { companyId },
    orderBy: { createdAt: "desc" },
  });
  if (!subscription) fail("A subscription is required before requesting renewal");
  if (!["TRIAL", "ACTIVE", "PAST_DUE", "EXPIRED", "CANCELLED"].includes(subscription.status)) {
    fail("Renewal cannot be requested in the current subscription state");
  }
  if (input.planId) {
    const plan = await tx.subscriptionPlan.findUnique({ where: { id: input.planId }, select: { id: true, isActive: true } });
    if (!plan?.isActive) fail("An active subscription plan is required");
  }
  if (input.licensedFactoryCount !== undefined) {
    const activeFactoryCount = await tx.factory.count({ where: { companyId, isActive: true } });
    const target=await tx.subscriptionPlan.findUniqueOrThrow({where:{id:input.planId??subscription.planId}});
    capacity(target.code,input.licensedFactoryCount,activeFactoryCount);

  }
  const requestedTerms: Prisma.InputJsonObject = {
    ...(input.planId ? { planId: input.planId } : {}),
    ...(input.billingCycle ? { billingCycle: input.billingCycle } : {}),
    ...(input.licensedFactoryCount !== undefined ? { licensedFactoryCount: input.licensedFactoryCount } : {}),
    ...(input.notes ? { notes: input.notes } : {}),
  };
  return tx.subscriptionActivityLog.create({
    data: {
      subscriptionId: subscription.id,
      performedById,
      type: "RENEWAL_REQUESTED",
      description: "Company Admin requested a renewal quotation",
      previousData: {
        planId: subscription.planId,
        billingCycle: subscription.billingCycle,
        licensedFactoryCount: subscription.licensedFactoryCount,
      },
      newData: requestedTerms,
      metadata: { requestStatus: "OPEN" },
    },
  });
});

export const requestCompanyFactoryUpgrade = async (
  companyId: string,
  performedById: string,
  input: { newFactoryCount: number; notes?: string },
) => runSerializable(async (tx) => {
  const subscription = await tx.companySubscription.findFirst({
    where: { companyId },
    orderBy: { createdAt: "desc" },
  });
  if (!subscription || subscription.status !== "ACTIVE") {
    fail("Factory upgrades can only be requested for an active paid subscription");
  }
  const activeFactoryCount = await tx.factory.count({ where: { companyId, isActive: true } });
  const plan=await tx.subscriptionPlan.findUniqueOrThrow({where:{id:subscription.planId}});
  capacity(plan.code,input.newFactoryCount,activeFactoryCount);
  if (input.newFactoryCount <= subscription.licensedFactoryCount) {
    fail("Requested factory quantity must exceed the current licensed quantity");
  }

  return tx.subscriptionActivityLog.create({
    data: {
      subscriptionId: subscription.id,
      performedById,
      type: "FACTORY_UPGRADE_REQUESTED",
      description: "Company Admin requested a prorated factory upgrade quotation",
      previousData: { licensedFactoryCount: subscription.licensedFactoryCount },
      newData: {
        newFactoryCount: input.newFactoryCount,
        ...(input.notes ? { notes: input.notes } : {}),
      },
      metadata: { requestStatus: "OPEN" },
    },
  });
});

export const getSubscriptionDashboard = async (
  query: { page: number; limit: number; status?: SubscriptionStatus; companyId?: string; planId?: string; billingCycle?: BillingCycle; from?: Date; to?: Date },
  now = new Date(),
) => {
  const where: Prisma.CompanySubscriptionWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.companyId ? { companyId: query.companyId } : {}),
    ...(query.planId ? { planId: query.planId } : {}),
    ...(query.billingCycle ? { billingCycle: query.billingCycle } : {}),
    ...(query.from || query.to ? { endDate: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
  };
  const revenueWhere: Prisma.CompanySubscriptionWhereInput = {
    ...where,
    status: query.status ?? { in: ["ACTIVE", "PAST_DUE", "CANCELLED"] },
  };
  const invoiceCompanyFilter = query.companyId ? { subscription: { companyId: query.companyId } } : {};
  const [statusCounts, subscriptions, pendingInvoices, verifiedPayments, subscribedCompanies, items, total] = await Promise.all([
    prisma.companySubscription.groupBy({ by: ["status"], where, _count: { _all: true } }),
    prisma.companySubscription.findMany({
      where: revenueWhere,
      select: { status: true, billingCycle: true, totalAmountSnapshot: true, currency: true, licensedFactoryCount: true, endDate: true, gracePeriodEndAt: true },
    }),
    prisma.subscriptionInvoice.groupBy({
      by: ["currency"],
      where: { status: "PENDING", ...invoiceCompanyFilter },
      _sum: { totalAmount: true },
    }),
    prisma.subscriptionPayment.groupBy({
      by: ["currency"],
      where: { status: "VERIFIED", ...invoiceCompanyFilter },
      _sum: { amount: true },
    }),
    prisma.companySubscription.findMany({ where, distinct: ["companyId"], select: { companyId: true } }),
    prisma.companySubscription.findMany({
      where,
      skip: (query.page - 1) * query.limit,
      take: query.limit,
      orderBy: { createdAt: "desc" },
      include: { company: { select: { id: true, name: true } }, plan: true },
    }),
    prisma.companySubscription.count({ where }),
  ]);

  const counts = Object.fromEntries(statusCounts.map(({ status, _count }) => [status, _count._all]));
  const revenue = new Map<string, { mrr: Prisma.Decimal; licensedFactories: number }>();
  for (const subscription of subscriptions) {
    const paidTermCurrent = !!subscription.endDate && subscription.endDate > now;
    const inGrace = subscription.status === "PAST_DUE" && !!subscription.gracePeriodEndAt && subscription.gracePeriodEndAt > now;
    if (subscription.status === "CANCELLED" && !paidTermCurrent) continue;
    if (subscription.status === "PAST_DUE" && !inGrace) continue;
    const current = revenue.get(subscription.currency) ?? { mrr: new Prisma.Decimal(0), licensedFactories: 0 };
    const mrr = subscription.billingCycle === "YEARLY"
      ? subscription.totalAmountSnapshot.div(12)
      : subscription.totalAmountSnapshot;
    current.mrr = current.mrr.add(mrr);
    current.licensedFactories += subscription.licensedFactoryCount;
    revenue.set(subscription.currency, current);
  }

  return {
    counts,
    totalSubscribedCompanies: subscribedCompanies.length,
    activeSubscriptions: subscriptions.filter((subscription) => subscription.status === "ACTIVE" || (subscription.status === "CANCELLED" && subscription.endDate && subscription.endDate > now)).length,
    expiringSubscriptions: subscriptions.filter((subscription) => subscription.status === "ACTIVE" && subscription.endDate && subscription.endDate > now && subscription.endDate.getTime() - now.getTime() <= 30 * 86400000).length,
    licensedFactories: [...revenue.entries()].map(([currency, values]) => ({ currency, count: values.licensedFactories })),
    mrr: [...revenue.entries()].map(([currency, values]) => ({ currency, amount: values.mrr.toDecimalPlaces(2).toString() })),
    arr: [...revenue.entries()].map(([currency, values]) => ({ currency, amount: values.mrr.mul(12).toDecimalPlaces(2).toString() })),
    outstandingInvoices: pendingInvoices.map(({ currency, _sum }) => ({ currency, amount: (_sum.totalAmount ?? new Prisma.Decimal(0)).toString() })),
    verifiedPayments: verifiedPayments.map(({ currency, _sum }) => ({ currency, amount: (_sum.amount ?? new Prisma.Decimal(0)).toString() })),
    subscriptions: items,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) },
    revenuePolicy: "MRR includes ACTIVE terms, PAST_DUE subscriptions inside grace, and CANCELLED subscriptions until their paid period ends. Suspended, trial, and expired subscriptions are excluded. Amounts remain separated by currency; GST and one-time invoices are excluded.",
  };
};

export const rejectPayment = async (id: string, reason: string, platformActorId?: string) => {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.subscriptionPayment.findUnique({ where: { id } });
    if (!payment) fail("Payment not found");
    const now = new Date();
    const result = await tx.subscriptionPayment.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "REJECTED", rejectedAt: now, rejectionReason: reason, notes: reason },
    });
    if (result.count !== 1) fail("Only pending payments can be rejected");
    await recordActivity(tx, { subscriptionId: payment.subscriptionId, type: "PAYMENT_REJECTED", platformActorId, description: "Manual payment rejected", previousData: { status: payment.status }, newData: { status: "REJECTED" }, metadata: { paymentId: id, reason } });
    return tx.subscriptionPayment.findUniqueOrThrow({ where: { id } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
};

export const markRefunded = async (id: string, reason?: string, platformActorId?: string) => {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.subscriptionPayment.findUnique({ where: { id } });
    if (!payment) fail("Payment not found");
    const now = new Date();
    const result = await tx.subscriptionPayment.updateMany({
      where: { id, status: "VERIFIED" },
      data: { status: "REFUNDED", refundedAt: now, notes: reason ?? payment.notes },
    });
    if (result.count !== 1) fail("Only verified payments can be refunded");
    await recordActivity(tx, { subscriptionId: payment.subscriptionId, type: "PAYMENT_REFUNDED", platformActorId, description: "Payment refund recorded", previousData: { status: payment.status }, newData: { status: "REFUNDED" }, metadata: { paymentId: id, reason: reason ?? null } });
    return tx.subscriptionPayment.findUniqueOrThrow({ where: { id } });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
};

export const getPlans = (activeOnly = false) => prisma.subscriptionPlan.findMany({
  where: activeOnly ? { isActive: true } : undefined,
  orderBy: { sortOrder: "asc" },
});

export const getPlanById = (id: string) => prisma.subscriptionPlan.findUniqueOrThrow({ where: { id } });

export const createPlan = (input: {
  name: string;
  code: string;
  description?: string;
  monthlyPricePerFactory: string;
  yearlyPricePerFactory: string;
  currency: string;
  features?: Record<string, boolean>;
  isActive?: boolean;
  sortOrder?: number;
}) => prisma.subscriptionPlan.create({
  data: {
    ...input,
    features: catalogFeatures(input.code,input.features),
    monthlyPricePerFactory: new Prisma.Decimal(input.monthlyPricePerFactory),
    yearlyPricePerFactory: new Prisma.Decimal(input.yearlyPricePerFactory),
  },
});

export const updatePlan = (id: string, input: {
  name?: string;
  code?: string;
  description?: string;
  monthlyPricePerFactory?: string;
  yearlyPricePerFactory?: string;
  currency?: string;
  features?: Record<string, boolean>;
  isActive?: boolean;
  sortOrder?: number;
}) => prisma.subscriptionPlan.findUniqueOrThrow({where:{id}}).then(plan=>{
  if(input.code!==undefined&&input.code!==plan.code)fail("Plan codes cannot be changed");
  return prisma.subscriptionPlan.update({
  where: { id },
  data: {
    ...input,
    ...(input.features !== undefined ? { features: catalogFeatures(plan.code,input.features) } : {}),
    ...(input.monthlyPricePerFactory !== undefined ? { monthlyPricePerFactory: new Prisma.Decimal(input.monthlyPricePerFactory) } : {}),
    ...(input.yearlyPricePerFactory !== undefined ? { yearlyPricePerFactory: new Prisma.Decimal(input.yearlyPricePerFactory) } : {}),
  },
});});

export const setPlanStatus = (id: string, isActive: boolean) =>
  prisma.subscriptionPlan.update({ where: { id }, data: { isActive } });

export const listSubscriptions = async (query: {
  page: number; limit: number; sortBy: "createdAt" | "updatedAt" | "endDate"; sortOrder: "asc" | "desc";
  status?: SubscriptionStatus; kind?: "TRIAL" | "PAID"; companyId?: string; planId?: string;
  billingCycle?: BillingCycle; from?: Date; to?: Date;
}) => {
  const where: Prisma.CompanySubscriptionWhereInput = {
    ...(query.status ? { status: query.status } : {}),
    ...(query.kind === "TRIAL" ? { trialStartAt: { not: null } } : query.kind === "PAID" ? { trialStartAt: null } : {}),
    ...(query.companyId ? { companyId: query.companyId } : {}),
    ...(query.planId ? { planId: query.planId } : {}),
    ...(query.billingCycle ? { billingCycle: query.billingCycle } : {}),
    ...(query.from || query.to ? { endDate: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lte: query.to } : {}) } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.companySubscription.findMany({
      where, skip: (query.page - 1) * query.limit, take: query.limit,
      orderBy: { [query.sortBy]: query.sortOrder },
      include: { company: { select: { id: true, name: true } }, plan: true, _count: { select: { payments: true } } },
    }),
    prisma.companySubscription.count({ where }),
  ]);
  return { items, total };
};

export const getSubscriptionById = (id: string) => prisma.companySubscription.findUniqueOrThrow({
  where: { id }, include: { company: true, plan: true, payments: { orderBy: { createdAt: "desc" } } },
});

export const listInvoices = async (input: BillingQuery<SubscriptionInvoiceStatus>, companyId?: string) => {
  const term = billingSearch(input.search ?? "");
  const filter: Prisma.SubscriptionInvoiceWhereInput = {
    ...(companyId ? { subscription: { companyId } } : {}),
    ...(input.search ? { OR: [
      { customerName: term }, { invoiceNumber: term }, { quoteNumber: term },
      { planNameSnapshot: term },
    ] } : {}),
  };
  const [items, groups] = await Promise.all([
    prisma.subscriptionInvoice.findMany({
      where: { ...filter, status: input.status }, skip: (input.page - 1) * input.limit,
      take: input.limit, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { plan: true, payments: { orderBy: { createdAt: "desc" } }, subscription: { select: { id: true, companyId: true } } },
    }),
    prisma.subscriptionInvoice.groupBy({ by: ["status"], where: filter, _count: { _all: true } }),
  ]);
  return { items, ...billingPage(Object.values(SubscriptionInvoiceStatus), groups, input.status) };
};

export const getInvoiceById = (id: string, companyId?: string) => prisma.subscriptionInvoice.findFirst({
  where: { id, ...(companyId ? { subscription: { companyId } } : {}) },
  include: { plan: true, payments: { orderBy: { createdAt: "desc" } }, subscription: { select: { id: true, companyId: true } } },
});

export const listActivity = async (input: { page: number; limit: number }, options: { subscriptionId?: string; companyId?: string } = {}) => {
  const where: Prisma.SubscriptionActivityLogWhereInput = {
    ...(options.subscriptionId ? { subscriptionId: options.subscriptionId } : {}),
    ...(options.companyId ? { subscription: { companyId: options.companyId } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.subscriptionActivityLog.findMany({ where, skip: (input.page - 1) * input.limit, take: input.limit, orderBy: { createdAt: "desc" }, include: { platformActor: { select: { id: true, name: true } }, performedBy: { select: { id: true, name: true } } } }),
    prisma.subscriptionActivityLog.count({ where }),
  ]);
  return { items, total };
};

export const listPayments = (subscriptionId: string) => prisma.subscriptionPayment.findMany({
  where: { subscriptionId }, orderBy: { createdAt: "desc" },
});

export const getSubscriptionByCompany = (id: string, companyId?: string) => prisma.companySubscription.findFirst({
  where: { id, ...(companyId ? { companyId } : {}) },
});

export const listCompanyPayments = (companyId: string) => prisma.subscriptionPayment.findMany({
  where: { subscription: { companyId } }, orderBy: { createdAt: "desc" },
});

export const getPaymentById = (id: string, companyId?: string) => prisma.subscriptionPayment.findFirst({
  where: { id, ...(companyId ? { subscription: { companyId } } : {}) },
});

type BillingQuery<T> = { page: number; limit: number; status?: T; search?: string };

function billingPage<T extends string>(
  statuses: T[], groups: { status: T; _count: { _all: number } }[], status?: T,
) {
  const counts = Object.fromEntries(statuses.map(key => [key, 0]));
  let all = 0;
  for (const group of groups) {
    counts[group.status] = group._count._all;
    all += group._count._all;
  }
  return { total: status ? counts[status] : all, analytics: { all, counts } };
}

function billingSearch(search: string) {
  return { contains: search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
}

export async function listPlatformPayments({ page, limit, search, status }: BillingQuery<SubscriptionPaymentStatus>) {
  const term = billingSearch(search ?? "");
  const filter: Prisma.SubscriptionPaymentWhereInput = search ? {
    OR: [
      { transactionReference: term }, { id: term },
      { subscription: { company: { name: term } } },
      { invoice: { invoiceNumber: term } }, { invoice: { quoteNumber: term } },
    ],
  } : {};
  const [items, groups] = await Promise.all([
    prisma.subscriptionPayment.findMany({
      where: { ...filter, status },
      skip: (page - 1) * limit, take: limit, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: {
        id: true, amount: true, currency: true, status: true, transactionReference: true,
        paymentMethod: true, provider: true, submittedAt: true, paymentDate: true,
        verifiedAt: true, refundedAt: true, rejectedAt: true, rejectionReason: true,
        failureReason: true, notes: true,
        invoice: { select: { invoiceNumber: true, quoteNumber: true, planNameSnapshot: true } },
        subscription: { select: { company: { select: { name: true } } } },
      },
    }),
    prisma.subscriptionPayment.groupBy({ by: ["status"], where: filter, _count: { _all: true } }),
  ]);
  return { items, ...billingPage(Object.values(SubscriptionPaymentStatus), groups, status) };
}
