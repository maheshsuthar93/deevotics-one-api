import { z } from "zod";

export const createCustomerSchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(150),

  phone: z.string().trim().max(20).optional(),

  email: z.string().trim().email("Invalid email").max(150).optional(),

  address: z.string().trim().max(500).optional(),

  contactName: z.string().trim().max(100).optional(),

  contactPhone: z.string().trim().max(20).optional(),

  contactEmail: z
    .string()
    .trim()
    .email("Invalid contact email")
    .max(150)
    .optional(),
});

export const updateCustomerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(150)
    .optional(),

  phone: z.string().trim().max(20).optional(),

  email: z.string().trim().email("Invalid email").max(150).optional(),

  address: z.string().trim().max(500).optional(),

  contactName: z.string().trim().max(100).optional(),

  contactPhone: z.string().trim().max(20).optional(),

  contactEmail: z
    .string()
    .trim()
    .email("Invalid contact email")
    .max(150)
    .optional(),
});
