// user.validation.ts

import { z } from "zod";
import { PackageStatus } from "../../generated/browser.js";

export const classifyRemainingAreaSchema = z.object({
  status: z.enum(["OFFCUT", "SCRAP"]),
});
export const createOptimizationSchema = z.object({
  orderId: z.string("orderId is required"),
});
