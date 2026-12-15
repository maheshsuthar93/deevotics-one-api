import { PaymentProvider } from "../../../generated/client.js";
import { createTrustedVerification, PaymentAttempt, PaymentInitiationResult, PaymentProviderAdapter, VerifiedPaymentResult } from "./payment-provider.js";

/**
 * Manual transfers happen outside Deevotics One. This adapter only accepts an
 * explicit Super Admin approval and normalizes the persisted payment attempt.
 */
export class ManualPaymentProvider implements PaymentProviderAdapter {
  readonly provider = PaymentProvider.MANUAL;

  async initiate(_attempt: PaymentAttempt): Promise<PaymentInitiationResult> {
    return { provider: this.provider, providerOrderId: null };
  }

  async verify(
    attempt: PaymentAttempt,
    context?: { manualApprovalUserId?: string },
  ): Promise<VerifiedPaymentResult> {
    if (!context?.manualApprovalUserId) {
      throw new Error("Manual payment verification requires an authorized Super Admin");
    }
    if (attempt.provider !== this.provider) {
      throw new Error("Payment attempt does not belong to the manual provider");
    }
    return createTrustedVerification({
      paymentAttemptId: attempt.id,
      provider: this.provider,
      providerOrderId: null,
      providerPaymentId: attempt.providerPaymentId,
      amount: attempt.amount,
      currency: attempt.currency,
      verified: true,
      verifiedAt: new Date(),
      metadata: { verifiedById: context.manualApprovalUserId },
    });
  }
}
