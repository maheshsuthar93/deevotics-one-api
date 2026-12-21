import { z } from "zod";
import {
  BillingCycle,
  PaymentMethod,
  SubscriptionInvoiceStatus,
  SubscriptionPaymentStatus,
  SubscriptionPricingType,
  SubscriptionStatus,
} from "../../generated/browser.js";

const id = z.uuid();
const money = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "Money must be a non-negative decimal string with at most two decimal places");
const positiveMoney = money.refine((value) => !/^0+(?:\.0+)?$/.test(value), "Money must be greater than zero");
const featureMap = z.record(z.string().regex(/^[a-z][a-zA-Z0-9_.-]{0,63}$/), z.boolean());
export const manualPaymentMethodSchema = z.enum(PaymentMethod).extract(["UPI", "BANK_TRANSFER", "CASH", "CHEQUE", "OTHER"]);
const invoiceSupplyTypeValues = {
  INTRA_STATE: "INTRA_STATE",
  INTER_STATE: "INTER_STATE",
  ZERO_RATED: "ZERO_RATED",
} as const;
const taxRegistrationStatusValues = {
  REGISTERED: "REGISTERED",
  UNREGISTERED: "UNREGISTERED",
} as const;
const subscriptionKindValues = { TRIAL: "TRIAL", PAID: "PAID" } as const;
const subscriptionSortField = { CREATED_AT: "createdAt", UPDATED_AT: "updatedAt", END_DATE: "endDate" } as const;
const sortOrder = { ASC: "asc", DESC: "desc" } as const;
export const invoiceSupplyTypeSchema = z.enum(invoiceSupplyTypeValues);
export const taxRegistrationStatusSchema = z.enum(taxRegistrationStatusValues);
export type ManualPaymentMethod = z.infer<typeof manualPaymentMethodSchema>;
export type InvoiceSupplyType = z.infer<typeof invoiceSupplyTypeSchema>;
export type TaxRegistrationStatus = z.infer<typeof taxRegistrationStatusSchema>;
const sellerDetailsSchema = z.object({
  legalName: z.string().trim().min(1),
  gstin: z.string().trim().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/).optional(),
  address: z.string().trim().min(1).optional(),
  state: z.string().trim().min(1).optional(),
  stateCode: z.string().trim().min(1).optional(),
  country: z.string().trim().min(1),
  email: z.email().optional(),
  phone: z.string().trim().min(1).optional(),
}).strict();

export const planSchema = z.object({
  name: z.string().trim().min(1),
  code: z.string().trim().min(1).max(60),
  description: z.string().optional(),
  monthlyPricePerFactory: positiveMoney,
  yearlyPricePerFactory: positiveMoney,
  currency: z.string().trim().length(3).default("INR"),
  features: featureMap.optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.int().optional(),
});
export const planUpdateSchema = planSchema.partial();
export const idSchema = z.object({ id });
export const trialSchema = z.object({ planId: id });
export const paidSchema = z.object({
  planId: id,
  billingCycle: z.enum(BillingCycle),
  licensedFactoryCount: z.int().min(1).default(1),
  paymentMethod: manualPaymentMethodSchema,
  transactionReference: z.string().optional(),
  paymentDate: z.coerce.date().optional(),
  receiptUrl: z.url().optional(),
  invoiceNumber: z.string().optional(),
  notes: z.string().optional(),
});
export const paymentSchema = z.object({
  amount: positiveMoney,
  currency: z.string().length(3).optional(),
  paymentMethod: manualPaymentMethodSchema,
  transactionReference: z.string().optional(),
  paymentDate: z.coerce.date().optional(),
  receiptUrl: z.url().optional(),
  invoiceNumber: z.string().optional(),
  notes: z.string().optional(),
});
export const reasonSchema = z.object({ reason: z.string().trim().min(1) });
export const planChangeSchema = z.object({ planId: id });
export const factoryCountSchema = z.object({ licensedFactoryCount: z.int().min(1) });
export const listSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sortBy: z.enum(subscriptionSortField).default("createdAt"),
  sortOrder: z.enum(sortOrder).default("desc"),
  status: z.enum(SubscriptionStatus).optional(),
  kind: z.enum(subscriptionKindValues).optional(),
  companyId: id.optional(),
  planId: id.optional(),
  billingCycle: z.enum(BillingCycle).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export const invoiceListSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(SubscriptionInvoiceStatus).optional(),
});
const search = z.string().trim().max(120).optional();
export const platformInvoiceListSchema = invoiceListSchema.extend({ search });
export const paymentListSchema = platformInvoiceListSchema.extend({
  status: z.enum(SubscriptionPaymentStatus).optional(),
});
export const activityListSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

const invoiceCommercialFields = z.object({
  planId: id,
  billingCycle: z.enum(BillingCycle),
  pricingType: z.enum(SubscriptionPricingType).default("STANDARD"),
  licensedFactoryCount: z.int().nonnegative(),
  customMonthlyPrice: money.optional(),
  customYearlyPrice: money.optional(),
  discountAmount: money.default("0"),
  gstRate: money,
  supplyType: invoiceSupplyTypeSchema,
  customerName: z.string().trim().min(1),
  customerGstin: z.string().trim().min(5).optional(),
  billingAddress: z.string().trim().min(1).optional(),
  placeOfSupply: z.string().trim().min(1),
  sacCode: z.string().trim().min(1),
  sellerDetailsSnapshot: sellerDetailsSchema,
  taxRegistrationStatus: taxRegistrationStatusSchema,
  quoteExpiresAt: z.coerce.date(),
  dueDate: z.coerce.date().optional(),
  notes: z.string().optional(),
});

const invoiceTaxFields = z.object({
  gstRate: money,
  supplyType: invoiceSupplyTypeSchema,
  customerGstin: z.string().trim().min(5).optional(),
  sellerDetailsSnapshot: sellerDetailsSchema,
  taxRegistrationStatus: taxRegistrationStatusSchema,
  quoteExpiresAt: z.coerce.date(),
});

function refineInvoiceTax(value: z.infer<typeof invoiceTaxFields>, context: z.RefinementCtx) {
  if (value.taxRegistrationStatus === "UNREGISTERED" && !/^0+(?:\.0+)?$/.test(value.gstRate)) {
    context.addIssue({ code: "custom", path: ["gstRate"], message: "Unregistered seller tax rate must be zero" });
  }
  if (value.taxRegistrationStatus === "REGISTERED" && !value.sellerDetailsSnapshot.gstin) {
    context.addIssue({ code: "custom", path: ["sellerDetailsSnapshot", "gstin"], message: "Registered seller GSTIN is required" });
  }
  if (value.taxRegistrationStatus === "UNREGISTERED" && value.sellerDetailsSnapshot.gstin) {
    context.addIssue({ code: "custom", path: ["sellerDetailsSnapshot", "gstin"], message: "Unregistered seller cannot provide a GSTIN" });
  }
  if (value.supplyType === "ZERO_RATED" && !/^0+(?:\.0+)?$/.test(value.gstRate)) {
    context.addIssue({ code: "custom", path: ["gstRate"], message: "Zero-rated supply must use a zero rate" });
  }
  if (Number(value.gstRate) > 100) {
    context.addIssue({ code: "custom", path: ["gstRate"], message: "GST rate cannot exceed 100 percent" });
  }
  if (value.customerGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value.customerGstin)) {
    context.addIssue({ code: "custom", path: ["customerGstin"], message: "Customer GSTIN format is invalid" });
  }
  if (value.quoteExpiresAt <= new Date()) {
    context.addIssue({ code: "custom", path: ["quoteExpiresAt"], message: "Quote expiry must be in the future" });
  }
}

const invoiceCommercialSchema = invoiceCommercialFields.superRefine((value, context) => {
  if (value.pricingType === "CUSTOM") {
    const price = value.billingCycle === "MONTHLY" ? value.customMonthlyPrice : value.customYearlyPrice;
    if (!price || /^0+(?:\.0+)?$/.test(price)) {
      context.addIssue({ code: "custom", path: [value.billingCycle === "MONTHLY" ? "customMonthlyPrice" : "customYearlyPrice"], message: "Custom pricing requires a positive price for this billing cycle" });
    }
  }
  refineInvoiceTax(value, context);
});

export const activationInvoiceSchema = invoiceCommercialSchema;
export const renewalInvoiceSchema = invoiceCommercialSchema;
export const factoryUpgradeInvoiceSchema = invoiceCommercialFields
  .omit({ planId: true, billingCycle: true, pricingType: true, licensedFactoryCount: true, customMonthlyPrice: true, customYearlyPrice: true, discountAmount: true })
  .extend({ newFactoryCount: z.int().positive() })
  .superRefine(refineInvoiceTax);

export const manualPaymentAttemptSchema = z.object({
  paymentMethod: manualPaymentMethodSchema,
  transactionReference: z.string().trim().min(1).optional(),
  paymentDate: z.coerce.date().optional(),
  receiptUrl: z.url().optional(),
  idempotencyKey: z.string().trim().min(8).max(120),
  notes: z.string().optional(),
});

// Company Admins may request commercial changes, but only Super Admins can
// create quotes or set custom pricing. Keep these payloads deliberately narrow.
export const companyRenewalRequestSchema = z.object({
  planId: id.optional(),
  billingCycle: z.enum(BillingCycle).optional(),
  licensedFactoryCount: z.int().nonnegative().optional(),
  notes: z.string().trim().max(1000).optional(),
}).strict();

export const companyFactoryUpgradeRequestSchema = z.object({
  newFactoryCount: z.int().positive(),
  notes: z.string().trim().max(1000).optional(),
}).strict();
