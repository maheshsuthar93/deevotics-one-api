import { BillingCycle, PaymentProvider, Prisma } from "../../../generated/client.js";

export type PaymentAttempt = {
  id: string;
  invoiceId: string | null;
  amount: Prisma.Decimal;
  currency: string;
  provider: PaymentProvider;
  providerOrderId: string | null;
  providerPaymentId: string | null;
};

export type PaymentInitiationResult = {
  provider: PaymentProvider;
  providerOrderId: string | null;
  checkoutUrl?: string;
  metadata?: Prisma.InputJsonValue;
};

const trustedVerificationBrand: unique symbol = Symbol("trustedPaymentVerification");

/** Normalized provider response. Only trusted provider adapters may create it. */
export type VerifiedPaymentResult = {
  paymentAttemptId: string;
  provider: PaymentProvider;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  amount: Prisma.Decimal;
  currency: string;
  verified: true;
  verifiedAt: Date;
  metadata?: Prisma.InputJsonValue;
  readonly [trustedVerificationBrand]: true;
};

export function createTrustedVerification(
  input: Omit<VerifiedPaymentResult, typeof trustedVerificationBrand>,
): VerifiedPaymentResult {
  return Object.freeze({ ...input, [trustedVerificationBrand]: true as const });
}

export function isTrustedVerification(value: unknown): value is VerifiedPaymentResult {
  return typeof value === "object" && value !== null &&
    (value as VerifiedPaymentResult)[trustedVerificationBrand] === true;
}

export interface PaymentProviderAdapter {
  readonly provider: PaymentProvider;
  initiate(attempt: PaymentAttempt): Promise<PaymentInitiationResult>;
  verify(attempt: PaymentAttempt, context?: { manualApprovalUserId?: string }): Promise<VerifiedPaymentResult>;
}

export type EntitlementSnapshot = {
  planId: string;
  billingCycle: BillingCycle;
  licensedFactoryCount: number;
  unitPrice: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
};
