import { z } from "zod";

const quotationBranding = {
  address: z.string().trim().max(500).nullish(),
  gstin: z.string().trim().toUpperCase().regex(/^[0-9A-Z]{15}$/).nullish(),
  quotationLogoUrl: z.string().max(80000).regex(/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+=*$/).nullish(),
};

export const createCompanySchema = z.object({
  ...quotationBranding,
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
  ...quotationBranding,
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
