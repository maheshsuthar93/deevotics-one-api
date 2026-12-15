import { z } from "zod";
import { GrainDirection } from "../../generated/browser.js";

const uuidSchema = z.string().uuid("Invalid ID");

export const createOrderItemPartSchema = z.object({
  orderItemId: uuidSchema,

  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(255, "Name cannot exceed 255 characters"),

  width: z.number().positive("Width must be greater than 0"),

  height: z.number().positive("Height must be greater than 0"),

  thickness: z.number().positive("Thickness must be greater than 0"),

  materialId: uuidSchema,

  quantity: z
    .number()
    .int("Quantity must be an integer")
    .positive("Quantity must be greater than 0"),

  rotatable: z.boolean().optional(),

  grainDirection: z.enum(GrainDirection).nullable().optional(),

  grain: z.boolean().optional(),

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
}).superRefine((data, context) => {
  const direction = data.grainDirection;
  const hasDirection = direction === GrainDirection.LENGTH || direction === GrainDirection.WIDTH;
  if (data.grain && !hasDirection) {
    context.addIssue({
      code: "custom",
      path: ["grainDirection"],
      message: "Select Length or Width when grain is enabled.",
    });
  } else if (!data.grain && hasDirection) {
    context.addIssue({
      code: "custom",
      path: ["grainDirection"],
      message: "Grain direction can only be set when grain is enabled.",
    });
  }
});

export const updateOrderItemPartSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Name is required")
      .max(255, "Name cannot exceed 255 characters")
      .optional(),

    width: z.number().positive("Width must be greater than 0").optional(),

    height: z.number().positive("Height must be greater than 0").optional(),

    thickness: z
      .number()
      .positive("Thickness must be greater than 0")
      .optional(),

    materialId: uuidSchema.optional(),

    quantity: z
      .number()
      .int("Quantity must be an integer")
      .positive("Quantity must be greater than 0")
      .optional(),

    rotatable: z.boolean().optional(),

    grainDirection: z.enum(GrainDirection).nullable().optional(),

    grain: z.boolean().optional(),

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
