// user.validation.ts

import { z } from "zod";
import {
  OptimizationMaterialGroupStatus,
  PackageStatus,
} from "../../generated/browser.js";

export const createOptimizationSchema = z.object({
  orderId: z.string("orderId is required"),
});

export const updateOptimizationSchema = z.object({
  id: z.string("optimizationId is required"),
  type: z.enum(OptimizationMaterialGroupStatus),
});
