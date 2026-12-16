import { z } from "zod";

export const createFullSheetSchema = z.object({
  grainDirection: z.enum(["NONE", "LENGTH", "WIDTH"]).optional(),
  materialId: z.string("Material ID is required").uuid("Invalid material ID"),

  warehouseId: z
    .string("Warehouse ID is required")
    .uuid("Invalid warehouse ID"),

  width: z.number("Width is required").positive("Width must be greater than 0"),

  height: z
    .number("Height is required")
    .positive("Height must be greater than 0"),

  quantity: z.number().int().positive().max(1000).default(1),

  notes: z.string().trim().max(500).optional(),

  referenceId: z.string().uuid("Invalid reference ID").optional(),
});

export const registerOffcutsSchema = createFullSheetSchema
  .pick({ materialId: true, warehouseId: true, width: true, height: true, quantity: true })
  .extend({ referenceId: z.string().uuid("Invalid reference ID") })
  .strict();

export const createOffcutSheetSchema = z.object({
  remainingAreaId: z.string().uuid(),
  parentId: z
    .string("Parent sheet ID is required")
    .uuid("Invalid parent sheet ID"),

  width: z.number("Width is required").positive("Width must be greater than 0"),

  height: z
    .number("Height is required")
    .positive("Height must be greater than 0"),

  notes: z.string().trim().max(500).optional(),
});

export const transferSheetSchema = z.object({
  sourceWarehouseId: z.string().uuid(),
  referenceId: z.string().uuid().optional(),
  warehouseId: z
    .string("Warehouse ID is required")
    .uuid("Invalid warehouse ID"),

  notes: z.string().trim().max(500).optional(),
});

export const sheetActionSchema = z.object({
  notes: z.string().trim().max(500).optional(),

  referenceId: z.string().uuid("Invalid reference ID").optional(),
});
