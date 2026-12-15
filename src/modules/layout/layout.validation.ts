import { z } from "zod";
import { OptimizationLayoutStatus } from "../../generated/browser.js";

export const createLayoutSchema = z.object({
  materialGroupId: z.string().uuid("Invalid material group ID"),
});

export const updateLayoutSchema = z
  .object({
    status: z.enum(OptimizationLayoutStatus).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, "At least one field is required");
