import { z } from "zod";
import { HardwareType, HardwareUnit } from "../../generated/browser.js";

export const createHardwareSchema = z.object({
  name: z.string().trim().min(2).max(100),
  type: z.enum(HardwareType, "Type is required"),
  unit: z.enum(HardwareUnit, "Unit is required"),

  modelNumber: z.string().trim().nullish(),
  size: z.string().trim().nullish(),
  brand: z.string().trim().optional(),
  finish: z.string().trim().optional(),
  specification: z.string().trim().optional(),

  minStock: z.number().nonnegative().optional(),
  isActive: z.boolean().optional(),

  warehouseId: z.string().trim().min(1),

  quantity: z.number().positive().default(1),
  notes: z.string().trim().optional(),
  referenceId: z.string().trim().optional(),
});

export const updateHardwareSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),

  type: z.enum(HardwareType, "Type is required"),

  unit: z.enum(HardwareUnit, "Unit is required"),

  modelNumber: z.string().trim().nullish(),
  size: z.string().trim().nullish(),
  brand: z.string().trim().optional(),

  finish: z.string().trim().optional(),

  specification: z.string().trim().optional(),

  minStock: z.number().nonnegative().optional(),

  isActive: z.boolean().optional(),
});
