import { z } from "zod";
import { WarehouseStatus } from "../../generated/browser.js";

export const createWarehouseSchema = z.object({
  companyId: z.string("Invalid company ID"),
  factoryId: z.string("Invalid factory ID"),

  name: z.string().trim().min(2).max(100),

  location: z.string().trim().max(255).optional(),

  contactName: z.string().trim().max(100).optional(),

  contactPhone: z.string().trim().max(20).optional(),

  contactEmail: z
    .string()
    .trim()
    .email("Invalid contact email")
    .max(100)
    .optional(),
});

export const updateWarehouseSchema = z.object({
  factoryId: z.string("Invalid factory ID").optional(),

  name: z.string().trim().min(2).max(100).optional(),

  location: z.string().trim().max(255).optional(),

  status: z.enum(WarehouseStatus).optional(),

  contactName: z.string().trim().max(100).optional(),

  contactPhone: z.string().trim().max(20).optional(),

  contactEmail: z
    .string()
    .trim()
    .email("Invalid contact email")
    .max(100)
    .optional(),
});
