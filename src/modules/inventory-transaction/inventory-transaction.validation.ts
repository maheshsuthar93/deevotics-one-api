import { z } from "zod";
import {
  InventoryReferenceType,
  InventoryTransactionType,
} from "../../generated/browser.js";

export const createInventoryTransactionSchema = z
  .object({
    materialId: z.string().uuid().optional(),

    // Hardware IDs are CUIDs; material IDs are UUIDs.
    hardwareId: z.string().trim().min(1).optional(),

    sheetId: z.never().optional(),
    destinationWarehouseId: z.string().uuid().optional(),
    warehouseId: z.string().uuid("Invalid warehouse ID"),

    quantityChange: z
      .number()
      .positive("Quantity change must be greater than 0"),

    transactionType: z.enum(InventoryTransactionType),

    notes: z.string().trim().max(500).optional(),

    referenceType: z.enum(InventoryReferenceType).optional(),

    referenceId: z.string().uuid().optional(),
  })
  .refine((data) => Boolean(data.materialId) !== Boolean(data.hardwareId), {
    message: "Exactly one of materialId or hardwareId must be provided",
    path: ["materialId"],
  });
