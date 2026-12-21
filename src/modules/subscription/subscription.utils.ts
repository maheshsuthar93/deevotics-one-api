import { BillingCycle, Prisma, SubscriptionStatus } from "../../generated/client.js";

export function addBillingPeriod(start: Date, cycle: BillingCycle): Date {
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();
  const day = start.getUTCDate();
  const startMonthEnd = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const targetYear = cycle === "YEARLY" ? year + 1 : year + Math.floor((month + 1) / 12);
  const targetMonth = cycle === "YEARLY" ? month : (month + 1) % 12;
  const targetMonthEnd = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = day === startMonthEnd ? targetMonthEnd : Math.min(day, targetMonthEnd);
  return new Date(Date.UTC(
    targetYear,
    targetMonth,
    targetDay,
    start.getUTCHours(),
    start.getUTCMinutes(),
    start.getUTCSeconds(),
    start.getUTCMilliseconds(),
  ));
}

export function calculateSubscriptionTotal(unit: Prisma.Decimal, licensedFactoryCount: number): Prisma.Decimal {
  if (!Number.isInteger(licensedFactoryCount) || licensedFactoryCount < 1) throw new Error("Licensed factory count must be at least one");
  return unit.mul(licensedFactoryCount).toDecimalPlaces(2);
}

export function gracePeriodEnd(expiry: Date): Date { return new Date(expiry.getTime() + 7 * 86400000); }

export function subscriptionAllowsOperationalWrite(
  status: SubscriptionStatus,
  dates: {
    trialEndAt: Date | null;
    endDate: Date | null;
    gracePeriodEndAt: Date | null;
    suspendedAt?: Date | null;
  },
  now = new Date(),
): boolean {
  if (status === "TRIAL") return !!dates.trialEndAt && dates.trialEndAt > now;
  if (status === "ACTIVE") {
    if (!dates.endDate) return false;
    if (dates.endDate > now) return true;
    const graceEnd = dates.gracePeriodEndAt ?? gracePeriodEnd(dates.endDate);
    return graceEnd > now;
  }
  if (status === "CANCELLED") {
    // Cancelling a suspended subscription must not restore operational access.
    return !dates.suspendedAt && !!dates.endDate && dates.endDate > now;
  }
  if (status === "PAST_DUE") {
    const graceEnd = dates.gracePeriodEndAt ?? (dates.endDate ? gracePeriodEnd(dates.endDate) : null);
    return !!graceEnd && graceEnd > now;
  }
  return false;
}

export function effectiveSubscriptionStatus(
  status: SubscriptionStatus,
  dates: { trialEndAt: Date | null; endDate: Date | null; gracePeriodEndAt: Date | null },
  now = new Date(),
): SubscriptionStatus {
  if (status === "TRIAL" && (!dates.trialEndAt || dates.trialEndAt <= now)) return "EXPIRED";
  if (status === "ACTIVE" && dates.endDate && dates.endDate <= now) {
    const graceEnd = dates.gracePeriodEndAt ?? gracePeriodEnd(dates.endDate);
    return graceEnd > now ? "PAST_DUE" : "EXPIRED";
  }
  if (status === "PAST_DUE") {
    const graceEnd = dates.gracePeriodEndAt ?? (dates.endDate ? gracePeriodEnd(dates.endDate) : null);
    if (!graceEnd || graceEnd <= now) return "EXPIRED";
  }
  if (status === "CANCELLED" && dates.endDate && dates.endDate <= now) return "EXPIRED";
  return status;
}

export function effectiveFactoryLimit(licensedFactoryCount: number, scheduledRenewalFactoryCount?: number) {
  return scheduledRenewalFactoryCount === undefined
    ? licensedFactoryCount
    : Math.min(licensedFactoryCount, scheduledRenewalFactoryCount);
}

export function subscriptionFeatureEnabled(features: unknown, feature: string): boolean {
  if (feature === "quotations") return true;
  if (features === null || features === undefined) return true;
  if (typeof features !== "object" || Array.isArray(features)) return false;
  const value = (features as Record<string, unknown>)[feature];
  return value === true;
}

export function renewalDates(
  current: {
    status: SubscriptionStatus;
    startDate: Date | null;
    endDate: Date | null;
    gracePeriodEndAt: Date | null;
  },
  cycle: BillingCycle,
  now = new Date(),
) {
  const extendsCurrentTerm = !!current.endDate && (
    current.endDate > now ||
    (current.status === "PAST_DUE" &&
      !!current.gracePeriodEndAt &&
      current.gracePeriodEndAt > now)
  );
  const periodStart = extendsCurrentTerm ? current.endDate! : now;

  return {
    startDate: extendsCurrentTerm
      ? current.startDate ?? periodStart
      : periodStart,
    endDate: addBillingPeriod(periodStart, cycle),
  };
}
