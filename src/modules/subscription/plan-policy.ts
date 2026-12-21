import type { Prisma } from "../../generated/client.js";

import { subscriptionFeatureEnabled } from "./subscription.utils.js";

export const companyPlan = "QUOTATION";
export const dependencies: Record<string, string[]> = {
  customers: [],
  projects: ["customers"],
  quotations: ["customers"],
  factories: [],
  warehouses: ["factories"],
  orders: ["customers", "factories"],
  inventory: ["warehouses"],
  production: ["orders", "inventory"],
  shipments: ["orders", "production"],
};
export function effectiveFeatures(snapshot: unknown, companyBilling: boolean) {
  const enabled = (key: string): boolean => {
    if (
      companyBilling &&
      !["customers", "projects", "quotations"].includes(key)
    )
      return false;
    return (
      subscriptionFeatureEnabled(snapshot, key) &&
      dependencies[key].every(enabled)
    );
  };
  return Object.fromEntries(
    Object.keys(dependencies).map((k) => [k, enabled(k)]),
  );
}
export function catalogFeatures(code: string, features: unknown) {
  const extra =
    typeof features === "object" &&
    features !== null &&
    !Array.isArray(features)
      ? features
      : {};
  return ["BASIC", "PROFESSIONAL", "ENTERPRISE", companyPlan].includes(code)
    ? { ...extra, ...effectiveFeatures(null, code === companyPlan) }
    : { ...extra, quotations: true };
}
export function capacity(code: string, count: number, active = 0) {
  const min = code === companyPlan ? 0 : code === "PROFESSIONAL" ? 2 : 1;
  const max =
    code === companyPlan
      ? 0
      : code === "BASIC"
        ? 1
        : code === "PROFESSIONAL"
          ? 3
          : 2147483647;
  if (!Number.isInteger(count) || count < min || count > max)
    throw Error(
      code +
        " requires " +
        (min === max ? min : code === "PROFESSIONAL" ? "2–3" : "at least one") +
        " licensed factories",
    );
  if (code !== companyPlan && active > count)
    throw Error("Capacity must cover " + active + " active factories");
  return count;
}
export function trialCapacity(code: string, active: number) {
  return capacity(
    code,
    code === companyPlan
      ? 0
      : Math.max(active, code === "PROFESSIONAL" ? 2 : 1),
    active,
  );
}
export class DowngradeConflict extends Error {
  readonly statusCode = 409;
}
export async function checkOpenWork(
  tx: Prisma.TransactionClient,
  companyId: string,
) {
  const [orders, optimizations, packages, shipments] = await Promise.all([
    tx.order.count({
      where: {
        companyId,
        isDeleted: false,
        status: { in: ["DRAFT", "APPROVED", "IN_PRODUCTION", "SHIPPED"] },
      },
    }),
    tx.optimization.count({ where: { companyId, status: "IN_PROGRESS" } }),
    tx.package.count({
      where: {
        companyId,
        status: "PACKING",
        order: {
          isDeleted: false,
          status: { notIn: ["DELIVERED", "CANCELLED"] },
        },
      },
    }),
    tx.shipment.count({
      where: { companyId, status: { notIn: ["CANCELLED", "DELIVERED"] } },
    }),
  ]);
  if (orders + optimizations + packages + shipments)
    throw new DowngradeConflict(
      `Complete or cancel outstanding work before switching to Quotation. Open orders: ${orders}, optimizations: ${optimizations}, packages: ${packages}, shipments: ${shipments}.`,
    );
}
