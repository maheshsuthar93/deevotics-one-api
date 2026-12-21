import { checkOpenWork } from "./plan-policy.js";
import { randomUUID } from "node:crypto";
import { PaymentProvider, Prisma } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";
import { ManualPaymentProvider } from "./payment-providers/manual-payment.provider.js";
import { runSerializable } from "./serializable-transaction.js";
import type { ManualPaymentMethod } from "./subscription.validation.js";

export async function createManualPaymentAttempt(input: {
  companyId: string;
  invoiceId: string;
  performedById: string;
  paymentMethod: ManualPaymentMethod;
  transactionReference?: string;
  paymentDate?: Date;
  receiptUrl?: string;
  idempotencyKey: string;
  notes?: string;
}) {
  const existing = await prisma.subscriptionPayment.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
    include: { invoice: { select: { subscription: { select: { companyId: true } } } } },
  });
  if (existing) {
    if (existing.invoiceId !== input.invoiceId || existing.invoice?.subscription.companyId !== input.companyId) {
      throw Object.assign(new Error("Idempotency key is already used for a different payment"), { statusCode: 409 });
    }
    return { payment: existing, initiation: await new ManualPaymentProvider().initiate(existing) };
  }

  let payment;
  try {
    payment = await runSerializable(async (tx) => {
      const invoice = await tx.subscriptionInvoice.findFirst({
        where: { id: input.invoiceId, subscription: { companyId: input.companyId } },
        include: { subscription: { select: { licensedFactoryCount: true } } },
      });
      if (!invoice) throw new Error("Invoice not found");
      if (invoice.status !== "PENDING") throw new Error("Invoice is not awaiting payment");
      const now = new Date();
      if (invoice.quoteExpiresAt && invoice.quoteExpiresAt <= now) throw new Error("Invoice quote has expired");
      if(invoice.newFactoryCount===0)await checkOpenWork(tx,input.companyId);
      else if (invoice.type === "RENEWAL" && invoice.newFactoryCount < invoice.subscription.licensedFactoryCount) {
        const activeFactoryCount = await tx.factory.count({ where: { companyId: input.companyId, isActive: true } });
        if (activeFactoryCount > invoice.newFactoryCount) {
          throw new Error(`Reduce active factories to ${invoice.newFactoryCount} or fewer before paying for this renewal quotation`);
        }
      }
      const pending = await tx.subscriptionPayment.findFirst({
        where: { invoiceId: invoice.id, status: { in: ["PENDING", "PROCESSING"] } },
      });
      if (pending) throw new Error("A payment attempt is already pending for this invoice");
      const attempt = await tx.subscriptionPayment.create({
        data: {
          subscriptionId: invoice.subscriptionId,
          invoiceId: invoice.id,
          amount: invoice.totalAmount,
          currency: invoice.currency,
          paymentMethod: input.paymentMethod,
          provider: PaymentProvider.MANUAL,
          status: "PENDING",
          transactionReference: input.transactionReference,
          paymentDate: input.paymentDate,
          receiptUrl: input.receiptUrl,
          idempotencyKey: input.idempotencyKey,
          notes: input.notes,
        },
      });
      await tx.subscriptionActivityLog.create({
        data: {
          subscriptionId: invoice.subscriptionId,
          performedById: input.performedById,
          type: "PAYMENT_RECORDED",
          description: "Manual payment submitted against an invoice",
          newData: { paymentId: attempt.id, invoiceId: invoice.id, amount: attempt.amount.toString(), currency: attempt.currency },
        },
      });
      return attempt;
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const concurrent = await prisma.subscriptionPayment.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
      if (concurrent?.invoiceId === input.invoiceId) {
        return { payment: concurrent, initiation: await new ManualPaymentProvider().initiate(concurrent) };
      }
    }
    throw error;
  }

  // Provider calls remain outside the database transaction. Manual initiation
  // is local; future adapters can safely initiate network checkout here.
  const provider = new ManualPaymentProvider();
  const initiation = await provider.initiate(payment);
  const updated = await prisma.subscriptionPayment.update({
    where: { id: payment.id },
    data: { providerOrderId: initiation.providerOrderId, providerMetadata: initiation.metadata ?? Prisma.JsonNull },
  });
  return { payment: updated, initiation };
}

export function newManualIdempotencyKey() {
  return randomUUID();
}
