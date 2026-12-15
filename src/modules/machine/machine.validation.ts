import { z } from "zod";
import { MachineType } from "../../generated/browser.js";

export const createMachineSchema = z.object({
  name: z.string().trim().min(2).max(100),
  type: z.enum(MachineType),
  kerf: z.number().finite().nonnegative().optional(),
  factoryId: z.string().trim().min(1),
  isActive: z.boolean().optional(),
});

export const updateMachineSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  type: z.enum(MachineType).optional(),
  kerf: z.number().finite().nonnegative().nullable().optional(),
  factoryId: z.string().trim().min(1).optional(),
  isActive: z.boolean().optional(),
});

export const machineQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().optional(),
  type: z.enum(MachineType).optional(),
  factoryId: z.string().trim().optional(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true").optional(),
});
