import { checkOpenWork } from "./plan-policy.js";
import { PaymentProvider, Prisma } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";
import { applyPaidInvoiceEntitlement } from "./subscription-entitlement.service.js";
import { isTrustedVerification, VerifiedPaymentResult } from "./payment-providers/payment-provider.js";
import { runSerializable } from "./serializable-transaction.js";

export function assertResultMatchesPayment(
  payment: { id: string; provider: PaymentProvider; amount: Prisma.Decimal; currency: string },
  result: VerifiedPaymentResult,
) {
  if (!isTrustedVerification(result) || !result.verified || result.paymentAttemptId !== payment.id) {
    throw new Error("Payment verification result is not trusted for this payment attempt");
  }
  if (result.provider !== payment.provider) throw new Error("Payment provider does not match the payment attempt");
  if (!payment.amount.equals(result.amount) || payment.currency !== result.currency) {
    throw new Error("Verified payment amount or currency does not match the recorded attempt");
  }
}

/** Internal settlement boundary shared by manual review and future verified webhooks. */
export class PaymentSettlementService {
  async settle(input: { result: VerifiedPaymentResult; verifiedById?: string | null }) {
    const { result, verifiedById = null } = input;
    return runSerializable(async (tx) => {
      const payment = await tx.subscriptionPayment.findUnique({
        where: { id: result.paymentAttemptId },
        include: { invoice: true, subscription: true },
      });
      if (!payment) throw new Error("Payment attempt not found");
      assertResultMatchesPayment(payment, result);
      if (!payment.invoiceId || !payment.invoice) {
        throw new Error("Legacy payment has no invoice; reconcile it before settlement");
      }

      if (payment.status === "VERIFIED" && payment.invoice.status === "PAID") {
        const subscription = await applyPaidInvoiceEntitlement(tx, payment.invoice.id, result.verifiedAt);
        return { payment, invoice: payment.invoice, subscription, alreadySettled: true };
      }
      if (!["PENDING", "PROCESSING"].includes(payment.status)) {
        throw new Error("Payment attempt is not in a settleable state");
      }
      if (payment.invoice.status !== "PENDING") {
        throw new Error("Invoice is not awaiting payment");
      }
      if (payment.invoice.quoteExpiresAt && payment.invoice.quoteExpiresAt <= result.verifiedAt) {
        throw new Error("Invoice quotation has expired");
      }
      if (!payment.invoice.totalAmount.equals(result.amount) || payment.invoice.currency !== result.currency) {
        throw new Error("Verified payment does not match the invoice total");
      }
      if(payment.invoice.newFactoryCount===0)await checkOpenWork(tx,payment.subscription.companyId);
      else if (payment.invoice.type === "RENEWAL" && payment.invoice.newFactoryCount < payment.subscription.licensedFactoryCount) {
        const activeFactoryCount = await tx.factory.count({
          where: { companyId: payment.subscription.companyId, isActive: true },
        });
        if (activeFactoryCount > payment.invoice.newFactoryCount) {
          throw new Error(`Upcoming renewal cannot reduce licensed factories below ${activeFactoryCount} active factories`);
        }
      }

      const updatedPayment = await tx.subscriptionPayment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: {
          status: "VERIFIED",
          verifiedAt: result.verifiedAt,
          platformVerifierId: verifiedById,
          providerOrderId: result.providerOrderId,
          providerPaymentId: result.providerPaymentId,
          providerMetadata: result.metadata,
        },
      });
      if (updatedPayment.count !== 1) throw new Error("Payment was already processed");
      const updatedInvoice = await tx.subscriptionInvoice.updateMany({
        where: { id: payment.invoice.id, status: "PENDING", paidAt: null },
        data: { status: "PAID", paidAt: result.verifiedAt },
      });
      if (updatedInvoice.count !== 1) throw new Error("Invoice was already settled");

      await tx.subscriptionActivityLog.create({
        data: {
          subscriptionId: payment.subscriptionId,
          platformActorId: verifiedById,
          type: "PAYMENT_VERIFIED",
          description: "Payment verified and invoice settled",
          previousData: { paymentStatus: payment.status, invoiceStatus: payment.invoice.status },
          newData: { paymentStatus: "VERIFIED", invoiceStatus: "PAID" },
          metadata: { paymentId: payment.id, invoiceId: payment.invoice.id, provider: payment.provider },
        },
      });
      const subscription = await applyPaidInvoiceEntitlement(tx, payment.invoice.id, result.verifiedAt);
      const refreshedPayment = await tx.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id } });
      const refreshedInvoice = await tx.subscriptionInvoice.findUniqueOrThrow({ where: { id: payment.invoice.id } });
      return { payment: refreshedPayment, invoice: refreshedInvoice, subscription, alreadySettled: false };
    });
  }

  async markFailed(input: { paymentAttemptId: string; reason: string }) {
    return runSerializable(async (tx) => {
      const payment = await tx.subscriptionPayment.findUnique({
        where: { id: input.paymentAttemptId },
        select: { id: true, subscriptionId: true, status: true },
      });
      if (!payment) throw new Error("Payment attempt not found");
      if (!["PENDING", "PROCESSING"].includes(payment.status)) {
        if (payment.status === "FAILED") return tx.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id } });
        throw new Error("Payment attempt cannot be marked failed from its current state");
      }
      const now = new Date();
      const update = await tx.subscriptionPayment.updateMany({
        where: { id: payment.id, status: payment.status },
        data: { status: "FAILED", failedAt: now, failureReason: input.reason.slice(0, 1000) },
      });
      if (update.count !== 1) throw new Error("Payment attempt changed concurrently");
      await tx.subscriptionActivityLog.create({
        data: {
          subscriptionId: payment.subscriptionId,
          type: "PAYMENT_FAILED",
          description: "Payment attempt failed",
          metadata: { paymentId: payment.id, reason: input.reason.slice(0, 1000) },
        },
      });
      return tx.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id } });
    });
  }
}

export const paymentSettlementService = new PaymentSettlementService();
