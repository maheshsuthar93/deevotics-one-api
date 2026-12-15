import { Router, type RequestHandler } from "express";
import { handleError, sendResponse } from "../../utils/apiResponse.js";
import { AuthError } from "../auth/auth.service.js";
import { loginSchema } from "../auth/auth.validation.js";
import * as companies from "../company/company.controller.js";
import { getCompanyById } from "../company/company.service.js";
import { getFactories } from "../factory/factory.controller.js";
import { getUsers, createUser, updateUser } from "../user/user.controller.js";
import { platformSubscriptions } from "../subscription/subscription.routes.js";
import { changePasswordSchema, companyParams } from "./platform.validation.js";
import * as service from "./platform.service.js";

const router = Router();
const attempts = new Map<string, { count: number; until: number }>();
setInterval(() => {
  for (const [key, entry] of attempts) if (entry.until <= Date.now()) attempts.delete(key);
}, 60000).unref();

const limitAttempts: RequestHandler = (req, res, next) => {
  const key = req.ip ?? "unknown";
  let entry = attempts.get(key);
  if (!entry || entry.until <= Date.now()) {
    entry = { count: 0, until: Date.now() + 60000 };
    attempts.set(key, entry);
  }
  if (++entry.count > 10) return sendResponse(res, 429, "Too many attempts. Try again in one minute.");
  next();
};

const handle = (fn: RequestHandler): RequestHandler => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (error) {
    if (error instanceof AuthError) return sendResponse(res, error.statusCode, error.message);
    handleError(res, error);
  }
};

export const authenticatePlatformUser = handle(async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
  const account = token && await service.authenticateToken(token);
  if (!account) return sendResponse(res, 401, "Platform authentication required");
  const { sessionVersion, ...user } = account;
  res.locals.platformUser = user;
  res.locals.sessionVersion = sessionVersion;
  next();
});

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET") res.on("finish", () => {
    console.info("Platform action", res.locals.platformUser?.id, req.method, req.originalUrl.split("?")[0], res.statusCode);
  });
  next();
});
router.post("/auth/login", limitAttempts, handle(async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const result = await service.login(email, password);
  res.locals.platformUser = result.user;
  sendResponse(res, 200, "Login successful", result);
}));
router.use(authenticatePlatformUser);
router.get("/auth/me", (_req, res) => sendResponse(res, 200, "Account", res.locals.platformUser));
router.post("/auth/logout", handle(async (_req, res) => {
  await service.revokeSessions(res.locals.platformUser.id, res.locals.sessionVersion);
  sendResponse(res, 200, "Signed out");
}));
router.post("/auth/change-password", limitAttempts, handle(async (req, res) => {
  await service.revokeSessions(res.locals.platformUser.id, res.locals.sessionVersion, changePasswordSchema.parse(req.body));
  sendResponse(res, 200, "Password changed");
}));
router.use(platformSubscriptions);
router.get("/companies", companies.getCompanies);
router.post("/companies", companies.createCompany);
router.get("/companies/:id", companies.getCompanyById);
router.put("/companies/:id", companies.updateCompany);

const selectCompany = handle(async (req, res, next) => {
  const { companyId } = companyParams.parse(req.params);
  if (!await getCompanyById(companyId)) return sendResponse(res, 404, "Company not found");
  res.locals.selectedCompanyId = companyId;
  next();
});
router.get("/companies/:companyId/factories", selectCompany, getFactories);
router.get("/companies/:companyId/users", selectCompany, getUsers);
router.post("/companies/:companyId/users", selectCompany, createUser);
router.put("/companies/:companyId/users/:id", selectCompany, updateUser);
router.use((_req, res) => sendResponse(res, 404, "Platform route not found"));
export default router;
