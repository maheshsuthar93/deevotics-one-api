// inventory-balance.validation.ts

import { z } from "zod";

export const createInventoryBalanceSchema = z.object({
  materialId: z.string("Material ID is required").uuid(),
  warehouseId: z.string("Warehouse ID is required").uuid(),
  quantity: z
    .number("Quantity must be a number")
    .min(0, "Quantity cannot be negative"),
});

export const updateInventoryBalanceSchema = z.object({
  quantity: z
    .number("Quantity must be a number")
    .min(0, "Quantity cannot be negative"),
});
