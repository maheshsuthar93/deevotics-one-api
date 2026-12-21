import { NextFunction, Request, Response } from "express";
import { UserRole } from "../generated/client.js";
import { sendResponse } from "../utils/apiResponse.js";
import { checkCompanySubscriptionAccess } from "../modules/subscription/subscription.service.js";

type Resource =
  | "companies" | "users" | "orders" | "quotations" | "customers" | "projects"
  | "shipments" | "inventory" | "warehouses" | "factories"
  | "production" | "dashboard";
type Action = "read" | "create" | "update" | "delete";

const grants: Record<UserRole, Partial<Record<Resource, Action[]>>> = {
  ADMIN: {
    companies: ["read", "update"],
    ...Object.fromEntries(
    (["users", "orders", "quotations", "customers", "projects", "shipments", "inventory", "warehouses", "factories", "production", "dashboard"] as Resource[])
      .map((resource) => [resource, ["read", "create", "update", "delete"]]),
    ),
  },
  MANAGER: Object.fromEntries(
    (["orders", "quotations", "customers", "projects", "shipments", "inventory", "warehouses", "factories", "production", "dashboard"] as Resource[])
      .map((resource) => [resource, ["read", "create", "update"]]),
  ),
  SALES: {
    quotations: ["read", "create", "update"], orders: ["read", "create", "update"], customers: ["read", "create", "update"],
    projects: ["read", "create", "update"], shipments: ["read"], dashboard: ["read"],
  },
  OPERATOR: {
    orders: ["read"], production: ["read", "create", "update"],
    shipments: ["read", "update"], inventory: ["read"], dashboard: ["read"],
  },
};

export function authorizeModule(resource: Resource) {
  return (req: Request, res: Response, next: NextFunction) => {
    const authUser = res.locals.authUser as
      | { role: UserRole; companyId: string }
      | undefined;
    const role = authUser?.role;
    if (!role || !authUser.companyId) return sendResponse(res, 401, "Authentication required");
    const lifecycleOperation = /\/(send|approve|reject|convert-to-order|pack|load|start-production|complete-production|select|cancel|classify|update-process-status)(\/|$)/.test(req.originalUrl);
    const action: Action = req.method === "GET" || req.method === "HEAD"
      ? "read"
      : req.method === "POST"
        ? lifecycleOperation ? "update" : "create"
        : req.method === "DELETE"
          ? "delete"
          : "update";

    if (!grants[role]?.[resource]?.includes(action)) {
      return sendResponse(res, 403, "You do not have permission to perform this action");
    }
    const operationalResource = [
      "orders", "quotations",
      "customers",
      "projects",
      "shipments",
      "warehouses",
      "factories",
      "production",
    ].includes(resource);
    const requestPath = req.originalUrl.split("?")[0];
    const operationalInventoryWrite =
      resource === "inventory" &&
      /^\/api\/(sheets|inventory-transactions|materials|hardwares)(\/|$)/.test(requestPath);
    const operational = operationalResource || operationalInventoryWrite;
    const factoryLicenseReduction = resource === "factories" &&
      (req.method === "DELETE" || (req.method === "PUT" && req.body?.isActive === false));
    if (operational && action !== "read" && !factoryLicenseReduction) {
      checkCompanySubscriptionAccess(authUser.companyId, `${action} ${resource}`, resource)
        .then(() => next())
        .catch((error: unknown) => sendResponse(res, 403, error instanceof Error ? error.message : "Subscription access denied"));
      return;
    }
    return next();
  };
}
