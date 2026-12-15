import { Router } from "express";
import * as c from "./subscription.controller.js";

export const platformSubscriptions = Router();
const router = Router();

platformSubscriptions.get("/subscription-plans", c.plans);
platformSubscriptions.get("/subscription-plans/:id", c.planGet);
platformSubscriptions.post("/subscription-plans", c.planCreate);
platformSubscriptions.put("/subscription-plans/:id", c.planUpdate);
platformSubscriptions.patch("/subscription-plans/:id/status", c.planStatus);

platformSubscriptions.get("/subscription-dashboard", c.dashboard);
platformSubscriptions.get("/subscriptions", c.listSubscriptions);
platformSubscriptions.get("/subscriptions/:id", c.subscriptionGet);
platformSubscriptions.get("/subscriptions/:id/activity", c.activityHistory);
platformSubscriptions.post("/companies/:companyId/subscription/trial", c.createTrial);
platformSubscriptions.post("/companies/:companyId/invoices/activation", c.createActivationInvoice);
platformSubscriptions.post("/companies/:companyId/subscription/activate", c.createPaid);
platformSubscriptions.post("/subscriptions/:id/renew", c.renew);
platformSubscriptions.post("/subscriptions/:id/invoices/renewal", c.createRenewalInvoice);
platformSubscriptions.post("/subscriptions/:id/invoices/factory-upgrade", c.createFactoryUpgradeInvoice);
platformSubscriptions.patch("/subscriptions/:id/change-plan", c.changePlan);
platformSubscriptions.patch("/subscriptions/:id/factories", c.changeFactories);
platformSubscriptions.patch("/subscriptions/:id/suspend", c.suspend);
platformSubscriptions.patch("/subscriptions/:id/reactivate", c.reactivate);
platformSubscriptions.patch("/subscriptions/:id/cancel", c.cancel);

platformSubscriptions.get("/invoices", c.invoiceList);
platformSubscriptions.get("/invoices/:invoiceId", c.invoiceGet);
platformSubscriptions.patch("/invoices/:invoiceId/cancel", c.cancelInvoice);
platformSubscriptions.get("/subscriptions/:id/payments", c.payments);
platformSubscriptions.post("/subscriptions/:id/payments", c.createPayment);
platformSubscriptions.get("/payments", c.paymentList);
platformSubscriptions.get("/payments/:paymentId", c.paymentGet);
platformSubscriptions.patch("/payments/:paymentId/verify", c.verifyPayment);
platformSubscriptions.patch("/payments/:paymentId/reject", c.rejectPayment);
platformSubscriptions.patch("/payments/:paymentId/refund", c.refundPayment);

router.get("/company/subscription", c.companySummary);
router.get("/company/subscription/plans", c.companyPlans);
router.get("/company/subscription/payments", c.companyPayments);
router.get("/company/subscription/payments/:paymentId", c.paymentGet);
router.get("/company/subscription/invoices", c.invoiceList);
router.get("/company/subscription/invoices/:invoiceId", c.invoiceGet);
router.post("/company/subscription/invoices/:invoiceId/payments", c.submitInvoicePayment);
router.get("/company/subscription/activity", c.activityHistory);
router.post("/company/subscription/factory-upgrade/request", c.factoryUpgradeRequest);
router.post("/company/subscription/renewal-request", c.renewalRequest);

export default router;
