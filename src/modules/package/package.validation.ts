import { z } from "zod";

const dimensionsSchema = {
  weight: z.number().finite().nonnegative().optional(),
  length: z.number().finite().positive().optional(),
  width: z.number().finite().positive().optional(),
  height: z.number().finite().positive().optional(),
};

const pieceIdsSchema = z
  .array(z.string().trim().min(1, "Each piece ID is required"))
  .optional()
  .refine(
    (pieceIds) => !pieceIds || new Set(pieceIds).size === pieceIds.length,
    "Duplicate piece IDs are not allowed",
  );

const hardwareItemsSchema = z
  .array(
    z
      .object({
        warehouseId: z.string().uuid(),
        hardwareId: z.string().trim().min(1, "hardwareId is required"),
        quantity: z
          .number()
          .finite()
          .positive("quantity must be greater than 0"),
      })
      .strict(),
  )
  .optional()
  .refine(
    (items) =>
      !items ||
      new Set(
        items.map((item) =>
          JSON.stringify([item.hardwareId, item.warehouseId]),
        ),
      ).size === items.length,
    "Duplicate hardware IDs are not allowed",
  );

export const createPackageSchema = z
  .object({
    referenceId: z.string().uuid().optional(),
    orderId: z.string().trim().min(1, "orderId is required"),
    shipmentId: z.string().trim().min(1).nullable().optional(),
    ...dimensionsSchema,
    packOnSave: z.boolean().optional(),
    // One Piece record represents one physical piece; no quantity is accepted.
    pieceIds: pieceIdsSchema,
    hardwareItems: hardwareItemsSchema,
  })
  .strict();

export const updatePackageSchema = z
  .object({
    orderId: z.string().trim().min(1).optional(),
    // null explicitly detaches a package from a shipment.
    shipmentId: z.string().trim().min(1).nullable().optional(),
    ...dimensionsSchema,
    packOnSave: z.boolean().optional(),
    // Provided => replace all piece assignments. Omitted => leave them unchanged.
    pieceIds: pieceIdsSchema,
    // Provided => replace all hardware assignments. Omitted => leave unchanged.
    hardwareItems: hardwareItemsSchema,
  })
  .strict();

export const addPackageHardwareSchema = z
  .object({
    warehouseId: z.string().uuid(),
    hardwareId: z.string().trim().min(1, "hardwareId is required"),
    quantity: z.number().finite().positive("quantity must be greater than 0"),
  })
  .strict();

export const updatePackageHardwareSchema = z
  .object({
    warehouseId: z.string().uuid().optional(),
    quantity: z.number().finite().positive("quantity must be greater than 0"),
  })
  .strict();

export const loadPackageSchema = z
  .object({
    warehouseId: z.string().trim().min(1, "warehouseId is required"),
  })
  .strict();
