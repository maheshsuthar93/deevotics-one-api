import { z } from "zod";

export const createFactorySchema = z.object({
  name: z
    .string("Factory name is required")
    .trim()
    .min(2, "Factory name must be at least 2 characters"),

  address: z.string().trim().optional(),

  city: z.string().trim().optional(),

  state: z.string().trim().optional(),

  phone: z.string().trim().optional(),

  email: z.email("Invalid email").optional(),

  isActive: z.boolean().optional(),

  kerf: z.number().finite().nonnegative("Kerf cannot be negative").optional(),
});

export const updateFactorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Factory name must be at least 2 characters")
    .optional(),

  address: z.string().trim().optional(),

  city: z.string().trim().optional(),

  state: z.string().trim().optional(),

  phone: z.string().trim().optional(),

  email: z.email("Invalid email").optional(),

  isActive: z.boolean().optional(),

  kerf: z.number().finite().nonnegative("Kerf cannot be negative").optional(),
});
