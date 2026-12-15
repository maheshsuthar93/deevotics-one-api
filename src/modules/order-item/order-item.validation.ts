import { z } from "zod";
import { AllocationStrategy } from "../../generated/browser.js";

const uuidSchema = z.string("Invalid ID");

export const createOrderItemSchema = z.object({
  orderId: uuidSchema,

  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(255, "Name cannot exceed 255 characters"),

  quantity: z
    .number()
    .int("Quantity must be an integer")
    .positive("Quantity must be greater than 0"),

  allocationStrategy: z.enum(AllocationStrategy).optional(),

  overallWidth: z
    .number()
    .positive("Overall width must be greater than 0")
    .optional(),

  overallHeight: z
    .number()
    .positive("Overall height must be greater than 0")
    .optional(),

  overallDepth: z
    .number()
    .positive("Overall depth must be greater than 0")
    .optional(),
});

export const updateOrderItemSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Name is required")
      .max(255, "Name cannot exceed 255 characters")
      .optional(),

    quantity: z
      .number()
      .int("Quantity must be an integer")
      .positive("Quantity must be greater than 0")
      .optional(),

    allocationStrategy: z.enum(AllocationStrategy).optional(),

    overallWidth: z
      .number()
      .positive("Overall width must be greater than 0")
      .optional(),

    overallHeight: z
      .number()
      .positive("Overall height must be greater than 0")
      .optional(),

    overallDepth: z
      .number()
      .positive("Overall depth must be greater than 0")
      .optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field is required",
  );
