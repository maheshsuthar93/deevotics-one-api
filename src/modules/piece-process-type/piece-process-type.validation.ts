import { z } from "zod";

export const createPieceProcessTypeSchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(1, "Name is required")
    .max(255),

  sequenceOrder: z.number("Sequence order is required").int().positive(),
});

export const updatePieceProcessTypeSchema = z
  .object({
    name: z
      .string("Name is required")
      .trim()
      .min(1, "Name is required")
      .max(255)
      .optional(),

    sequenceOrder: z
      .number("Sequence order is required")
      .int()
      .positive()
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field is required",
  });
