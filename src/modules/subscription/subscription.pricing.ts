import {companyPlan} from "./plan-policy.js";
import { BillingCycle, Prisma, SubscriptionPricingType } from "../../generated/client.js";
import type { InvoiceSupplyType } from "./subscription.validation.js";
import { addBillingPeriod, calculateSubscriptionTotal } from "./subscription.utils.js";

export type PriceSource = {
  monthlyPricePerFactory: Prisma.Decimal;
  yearlyPricePerFactory: Prisma.Decimal;
};

export function resolveUnitPrice(input: {
  pricingType: SubscriptionPricingType;
  plan: PriceSource;
  billingCycle: BillingCycle;
  customMonthlyPrice?: Prisma.Decimal | null;
  customYearlyPrice?: Prisma.Decimal | null;
}): Prisma.Decimal {
  const custom = input.billingCycle === "MONTHLY"
    ? input.customMonthlyPrice
    : input.customYearlyPrice;
  const price = input.pricingType === "CUSTOM"
    ? custom
    : input.billingCycle === "MONTHLY"
      ? input.plan.monthlyPricePerFactory
      : input.plan.yearlyPricePerFactory;
  if (!price || price.lessThanOrEqualTo(0)) {
    throw new Error("A positive price is required for the selected billing cycle");
  }
  return price.toDecimalPlaces(2);
}

export function calculateFactoryUpgradeProration(input: {
  unitPrice: Prisma.Decimal;
  billingCycle: BillingCycle;
  periodStart: Date;
  periodEnd: Date;
  effectiveAt: Date;
  addedFactoryCount: number;
}): Prisma.Decimal {
  const { periodStart, periodEnd, effectiveAt, addedFactoryCount } = input;
  if (!Number.isInteger(addedFactoryCount) || addedFactoryCount < 1) {
    throw new Error("Added factory count must be a positive integer");
  }
  if (periodEnd <= periodStart || effectiveAt < periodStart || effectiveAt >= periodEnd) {
    throw new Error("Factory upgrade must occur inside a valid paid billing period");
  }
  const expectedEnd = addBillingPeriod(periodStart, input.billingCycle);
  if (expectedEnd.getTime() !== periodEnd.getTime()) {
    throw new Error("Billing period does not match its selected cycle");
  }
  const remaining = new Prisma.Decimal(periodEnd.getTime() - effectiveAt.getTime());
  const duration = new Prisma.Decimal(periodEnd.getTime() - periodStart.getTime());
  return input.unitPrice
    .mul(addedFactoryCount)
    .mul(remaining)
    .div(duration)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function calculateInvoiceTax(input: {
  subtotal: Prisma.Decimal;
  discountAmount?: Prisma.Decimal;
  gstRatePercent: Prisma.Decimal;
  supply: InvoiceSupplyType;
}) {
  const zero = new Prisma.Decimal(0);
  const subtotal = input.subtotal.toDecimalPlaces(2);
  const discountAmount = (input.discountAmount ?? zero).toDecimalPlaces(2);
  const gstRate = input.gstRatePercent.toDecimalPlaces(2);
  if (subtotal.isNegative() || discountAmount.isNegative() || gstRate.isNegative()) {
    throw new Error("Invoice amounts and tax rate cannot be negative");
  }
  if (discountAmount.greaterThan(subtotal)) {
    throw new Error("Discount cannot exceed invoice subtotal");
  }
  const taxableAmount = subtotal.sub(discountAmount).toDecimalPlaces(2);
  const totalTaxAmount = input.supply === "ZERO_RATED"
    ? zero
    : taxableAmount.mul(gstRate).div(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  const cgstAmount = input.supply === "INTRA_STATE"
    ? totalTaxAmount.div(2).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : zero;
  const sgstAmount = input.supply === "INTRA_STATE"
    ? totalTaxAmount.sub(cgstAmount)
    : zero;
  const igstAmount = input.supply === "INTER_STATE" ? totalTaxAmount : zero;
  return {
    subtotal,
    discountAmount,
    taxableAmount,
    gstRate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTaxAmount,
    totalAmount: taxableAmount.add(totalTaxAmount).toDecimalPlaces(2),
  };
}

export function recurringAmount(unitPrice: Prisma.Decimal, licensedFactoryCount: number) {
  return calculateSubscriptionTotal(unitPrice, licensedFactoryCount);
}

export function planAmount(code:string,unitPrice:Prisma.Decimal,licensedFactoryCount:number){
  return code===companyPlan ? unitPrice.toDecimalPlaces(2) : recurringAmount(unitPrice,licensedFactoryCount);
}
