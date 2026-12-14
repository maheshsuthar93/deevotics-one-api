import { z } from "zod";

export const createCompanySchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(2, "Name must be at least 2 characters"),
  isActive: z.boolean().optional(),
  serviceType: z.string().trim().max(120).nullish(),
  ownerName: z.string().trim().max(120).nullish(),
  ownerEmail: z.string().trim().email().max(254).nullish(),
  ownerPhone: z.string().trim().max(40).nullish(),
});

export const updateCompanySchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(2, "Name must be at least 2 characters")
    .optional(),
  isActive: z.boolean().optional(),
  serviceType: z.string().trim().max(120).nullish(),
  ownerName: z.string().trim().max(120).nullish(),
  ownerEmail: z.string().trim().email().max(254).nullish(),
  ownerPhone: z.string().trim().max(40).nullish(),
});
