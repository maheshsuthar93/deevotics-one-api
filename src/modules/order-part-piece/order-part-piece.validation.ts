import { z } from "zod";

const uuidSchema = z.string().uuid("Invalid ID");

export const createPieceSchema = z.object({
  width: z.number().positive("Width must be greater than 0"),

  height: z.number().positive("Height must be greater than 0"),

  thickness: z.number().positive("Thickness must be greater than 0"),

  barcode: z.string().trim().optional(),

  qrCode: z.string().trim().optional(),

  edgeBandTop: z.number().min(0, "Edge band top cannot be negative").optional(),

  edgeBandBottom: z
    .number()
    .min(0, "Edge band bottom cannot be negative")
    .optional(),

  edgeBandLeft: z
    .number()
    .min(0, "Edge band left cannot be negative")
    .optional(),

  edgeBandRight: z
    .number()
    .min(0, "Edge band right cannot be negative")
    .optional(),
});

export const updatePieceSchema = z
  .object({
    width: z.number().positive("Width must be greater than 0").optional(),

    height: z.number().positive("Height must be greater than 0").optional(),

    thickness: z
      .number()
      .positive("Thickness must be greater than 0")
      .optional(),

    barcode: z.string().trim().optional(),

    qrCode: z.string().trim().optional(),

    edgeBandTop: z
      .number()
      .min(0, "Edge band top cannot be negative")
      .optional(),

    edgeBandBottom: z
      .number()
      .min(0, "Edge band bottom cannot be negative")
      .optional(),

    edgeBandLeft: z
      .number()
      .min(0, "Edge band left cannot be negative")
      .optional(),

    edgeBandRight: z
      .number()
      .min(0, "Edge band right cannot be negative")
      .optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field is required",
  );
