import { Request, Response } from "express";
import { z } from "zod";

import { handleError, sendResponse } from "../../utils/apiResponse.js";
import * as service from "./subscription.service.js";
import * as validation from "./subscription.validation.js";
import { ManualPaymentProvider } from "./payment-providers/manual-payment.provider.js";
import { paymentSettlementService } from "./payment-settlement.service.js";
import { createManualPaymentAttempt } from "./payment-attempt.service.js";
import * as invoiceService from "./subscription-invoice.service.js";

type AuthUser = {
  id: string;
  role: string;
  companyId: string;
};

const getAuthUser = (res: Response) => res.locals.authUser as AuthUser;

const requireSuperAdmin = (res: Response) => {
  if (!res.locals.platformUser) {
    throw Object.assign(new Error("Only Super Admin can perform this action"), {
      statusCode: 403,
    });
  }
};

const handleRequest =
  (handler: (req: Request, res: Response) => Promise<unknown>) =>
  async (req: Request, res: Response) => {
    try {
      await handler(req, res);
    } catch (error) {
      if (error instanceof z.ZodError) {
        return handleError(res, error);
      }

      if (typeof error === "object" && error && "statusCode" in error) {
        const statusCode = Number((error as { statusCode: number }).statusCode);
        const message = error instanceof Error ? error.message : "Request failed";
        return sendResponse(res, statusCode, message);
      }

      if (error instanceof Error && error.constructor.name.startsWith("Prisma")) {
        return handleError(res, error);
      }

      if (error instanceof Error && /not found/i.test(error.message)) {
        return sendResponse(res, 404, error.message);
      }

      if (error instanceof Error) {
        return sendResponse(res, 400, error.message);
      }

      return handleError(res, error);
    }
  };

export const plans = handleRequest(async (req, res) => {
  const result = await service.getPlans(!res.locals.platformUser);

  return sendResponse(res, 200, "Subscription plans fetched", result);
});

export const planGet = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const plan = await service.getPlanById(req.params.id as string);

  return sendResponse(res, 200, "Subscription plan fetched", plan);
});

export const planCreate = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.planSchema.parse(req.body);
  const plan = await service.createPlan(input);

  return sendResponse(res, 201, "Subscription plan created", plan);
});

export const planUpdate = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.planUpdateSchema.parse(req.body);
  const plan = await service.updatePlan(req.params.id as string, input);

  return sendResponse(res, 200, "Subscription plan updated", plan);
});

export const planStatus = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = z.object({ isActive: z.boolean() }).parse(req.body);
  const plan = await service.setPlanStatus(req.params.id as string, input.isActive);

  return sendResponse(res, 200, "Subscription plan status updated", plan);
});

export const createTrial = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.trialSchema.parse(req.body);
  const subscription = await service.createTrial(
    req.params.companyId as string,
    input.planId,
    res.locals.platformUser.id,
  );

  return sendResponse(res, 201, "Trial subscription created", subscription);
});

export const createActivationInvoice = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.activationInvoiceSchema.parse(req.body);
  const result = await invoiceService.createActivationInvoice(
    req.params.companyId as string,
    input,
    res.locals.platformUser.id,
  );
  return sendResponse(res, 201, "Activation quotation created", result);
});

export const createRenewalInvoice = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.renewalInvoiceSchema.parse(req.body);
  const result = await invoiceService.createRenewalInvoice(
    req.params.id as string,
    input,
    res.locals.platformUser.id,
  );
  return sendResponse(res, 201, "Renewal quotation created", result);
});

export const createFactoryUpgradeInvoice = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.factoryUpgradeInvoiceSchema.parse(req.body);
  const result = await invoiceService.createFactoryUpgradeInvoice(
    req.params.id as string,
    input,
    res.locals.platformUser.id,
  );
  return sendResponse(res, 201, "Factory upgrade quotation created", result);
});

export const cancelInvoice = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const invoice = await invoiceService.cancelPendingInvoice(
    req.params.invoiceId as string,
    res.locals.platformUser.id,
  );
  return sendResponse(res, 200, "Invoice cancelled", invoice);
});

export const submitInvoicePayment = handleRequest(async (req, res) => {
  const user = getAuthUser(res);
  if (user.role !== "ADMIN" || !user.companyId) {
    throw Object.assign(new Error("Company Admin access required"), { statusCode: 403 });
  }
  const input = validation.manualPaymentAttemptSchema.parse(req.body);
  const result = await createManualPaymentAttempt({
    companyId: user.companyId,
    invoiceId: req.params.invoiceId as string,
    performedById: user.id,
    ...input,
  });
  return sendResponse(res, 201, "Manual payment attempt submitted", result);
});

export const createPaid = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  throw Object.assign(new Error("Direct activation is disabled. Create an activation quotation at /platform/companies/:companyId/invoices/activation"), { statusCode: 409 });
});

export const renewalRequest = handleRequest(async (req, res) => {
  const authUser = getAuthUser(res);
  if (authUser.role !== "ADMIN" || !authUser.companyId) {
    throw Object.assign(new Error("Company Admin access required"), { statusCode: 403 });
  }
  const input = validation.companyRenewalRequestSchema.parse(req.body);
  const request = await service.requestCompanyRenewal(authUser.companyId, authUser.id, input);
  return sendResponse(res, 201, "Renewal quotation request submitted", request);
});

export const factoryUpgradeRequest = handleRequest(async (req, res) => {
  const authUser = getAuthUser(res);
  if (authUser.role !== "ADMIN" || !authUser.companyId) {
    throw Object.assign(new Error("Company Admin access required"), { statusCode: 403 });
  }
  const input = validation.companyFactoryUpgradeRequestSchema.parse(req.body);
  const request = await service.requestCompanyFactoryUpgrade(authUser.companyId, authUser.id, input);
  return sendResponse(res, 201, "Factory upgrade quotation request submitted", request);
});

export const listSubscriptions = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const query = validation.listSchema.parse(req.query);
  const { items, total } = await service.listSubscriptions(query);

  return sendResponse(res, 200, "Subscriptions fetched", items, {
    page: query.page,
    limit: query.limit,
    total,
    totalPages: Math.ceil(total / query.limit),
  });
});

export const dashboard = handleRequest(async (_req, res) => {
  requireSuperAdmin(res);
  const query = validation.listSchema.parse(_req.query);
  const result = await service.getSubscriptionDashboard(query);
  return sendResponse(res, 200, "Subscription dashboard fetched", result);
});

export const subscriptionGet = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const subscription = await service.getSubscriptionById(req.params.id as string);

  return sendResponse(res, 200, "Subscription fetched", subscription);
});

export const invoiceList = handleRequest(async (req, res) => {
  const user = getAuthUser(res);
  const adminRoute = Boolean(res.locals.platformUser);
  if (!adminRoute && (user.role !== "ADMIN" || !user.companyId)) {
    throw Object.assign(new Error("Company Admin access required"), { statusCode: 403 });
  }
  const query = (adminRoute ? validation.platformInvoiceListSchema : validation.invoiceListSchema).parse(req.query);
  const { items, total, analytics } = await service.listInvoices(query, adminRoute ? undefined : user.companyId);
  return sendResponse(res, 200, "Subscription invoices fetched", items, {
    ...(adminRoute && { analytics }),
    page: query.page,
    limit: query.limit,
    total,
    totalPages: Math.ceil(total / query.limit),
  });
});

export const invoiceGet = handleRequest(async (req, res) => {
  const user = getAuthUser(res);
  const adminRoute = Boolean(res.locals.platformUser);
  if (!adminRoute && (user.role !== "ADMIN" || !user.companyId)) {
    throw Object.assign(new Error("Company Admin access required"), { statusCode: 403 });
  }
  const invoice = await service.getInvoiceById(req.params.invoiceId as string, adminRoute ? undefined : user.companyId);
  if (!invoice) throw new Error("Invoice not found");
  return sendResponse(res, 200, "Subscription invoice fetched", invoice);
});

export const activityHistory = handleRequest(async (req, res) => {
  const user = getAuthUser(res);
  const subscriptionId = req.params.id as string | undefined;
  const adminRoute = Boolean(res.locals.platformUser);
  if (!adminRoute && (user.role !== "ADMIN" || !user.companyId)) {
    throw Object.assign(new Error("Company Admin access required"), { statusCode: 403 });
  }
  const { page, limit } = validation.activityListSchema.parse(req.query);
  const { items, total } = await service.listActivity({ page, limit }, {
    ...(subscriptionId ? { subscriptionId } : {}),
    ...(!adminRoute ? { companyId: user.companyId } : {}),
  });
  return sendResponse(res, 200, "Subscription activity fetched", items, {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
});

export const companySummary = handleRequest(async (_req, res) => {
  const authUser = getAuthUser(res);
  if (authUser.role !== "ADMIN" || !authUser.companyId) {
    throw Object.assign(new Error("Company Admin access required"), {
      statusCode: 403,
    });
  }

  const summary = await service.getCompanySummary(authUser.companyId);
  return sendResponse(res, 200, "Subscription summary fetched", summary);
});

export const companyPlans = plans;

export const createPayment = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  throw Object.assign(new Error("Direct subscription payments are disabled. Submit payment against a pending invoice"), { statusCode: 409 });
});

export const verifyPayment = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const payment = await service.getPaymentById(req.params.paymentId as string);
  if (!payment) throw new Error("Payment not found");
  if (payment.provider !== "MANUAL") {
    throw Object.assign(new Error("This payment must be verified by its provider adapter"), { statusCode: 409 });
  }
  const verifiedById = res.locals.platformUser.id;
  const provider = new ManualPaymentProvider();
  const result = await provider.verify(payment, { manualApprovalUserId: verifiedById });
  const settled = payment.invoiceId
    ? await paymentSettlementService.settle({ result, verifiedById })
    : await service.verifyPayment(payment.id, verifiedById);

  return sendResponse(res, 200, "Payment verified and subscription activated", settled);
});

export const rejectPayment = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.reasonSchema.parse(req.body);
  const payment = await service.rejectPayment(
    req.params.paymentId as string,
    input.reason,
    res.locals.platformUser.id,
  );

  return sendResponse(res, 200, "Payment rejected", payment);
});

export const refundPayment = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const input = validation.reasonSchema.optional().parse(req.body);
  const payment = await service.markRefunded(
    req.params.paymentId as string,
    input?.reason,
    res.locals.platformUser.id,
  );

  return sendResponse(res, 200, "Payment marked refunded", payment);
});

export const payments = handleRequest(async (req, res) => {
  const authUser = getAuthUser(res);

  const subscription = await service.getSubscriptionByCompany(req.params.id as string,
    res.locals.platformUser ? undefined : authUser.companyId);
  if (!subscription) throw new Error("Subscription not found");
  const result = await service.listPayments(subscription.id);

  return sendResponse(res, 200, "Payments fetched", result);
});

export const companyPayments = handleRequest(async (_req, res) => {
  const authUser = getAuthUser(res);
  if (authUser.role !== "ADMIN" || !authUser.companyId) {
    throw Object.assign(new Error("Company membership required"), {
      statusCode: 403,
    });
  }

  const result = await service.listCompanyPayments(authUser.companyId);

  return sendResponse(res, 200, "Payments fetched", result);
});

export const paymentGet = handleRequest(async (req, res) => {
  const authUser = getAuthUser(res);
  if (!res.locals.platformUser && authUser.role !== "ADMIN") {
    throw Object.assign(new Error("Company Admin access required"), {
      statusCode: 403,
    });
  }
  const payment = await service.getPaymentById(req.params.paymentId as string,
    res.locals.platformUser ? undefined : authUser.companyId);

  if (!payment) {
    throw new Error("Payment not found");
  }

  return sendResponse(res, 200, "Payment fetched", payment);
});

export const renew = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  throw Object.assign(new Error("Direct renewals are disabled. Create a renewal quotation at /platform/subscriptions/:id/invoices/renewal"), { statusCode: 409 });
});

export const changePlan = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  throw Object.assign(new Error("Plan changes take effect through a renewal quotation, not immediately. Use /platform/subscriptions/:id/invoices/renewal"), { statusCode: 409 });
});

export const changeFactories = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  throw Object.assign(new Error("Factory increases require a prorated quotation; decreases take effect through a renewal quotation"), { statusCode: 409 });
});

export const suspend = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const updated = await service.suspendSubscription(req.params.id as string, res.locals.platformUser.id);

  return sendResponse(res, 200, "Subscription suspended", updated);
});

export const reactivate = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const updated = await service.reactivateSubscription(req.params.id as string, res.locals.platformUser.id);

  return sendResponse(res, 200, "Subscription reactivated", updated);
});

export const cancel = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const updated = await service.cancelSubscription(
    req.params.id as string,
    res.locals.platformUser.id,
  );
  return sendResponse(res, 200, "Subscription cancelled", updated);
});

export const paymentList = handleRequest(async (req, res) => {
  requireSuperAdmin(res);
  const query = validation.paymentListSchema.parse(req.query);
  const { items, total, analytics } = await service.listPlatformPayments(query);
  return sendResponse(res, 200, "Payments fetched", items, {
    page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit), analytics,
  });
});
