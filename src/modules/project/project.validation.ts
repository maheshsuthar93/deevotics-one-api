import { z } from "zod";
import { ProjectStatus } from "../../generated/browser.js";

export const createProjectSchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(150),

  description: z.string().trim().max(1000).nullable().optional(),

  status: z.enum(ProjectStatus).optional(),

  startDate: z.string().nullable().optional(),

  expectedEndDate: z.string().nullable().optional(),

  deliveryAddress: z.string().trim().max(255).nullable().optional(),
  deliveryAddress2: z.string().trim().max(255).nullable().optional(),
  deliveryCity: z.string().trim().max(100).nullable().optional(),
  deliveryState: z.string().trim().max(100).nullable().optional(),
  deliveryPostalCode: z.string().trim().max(20).nullable().optional(),
  deliveryCountry: z.string().trim().max(100).nullable().optional(),

  contactName: z.string().trim().max(100).nullable().optional(),

  contactPhone: z.string().trim().max(20).nullable().optional(),

  contactEmail: z
    .string()
    .trim()
    .email("Invalid email format")
    .max(150)
    .nullable()
    .optional(),
});

export const updateProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(150)
    .optional(),

  description: z.string().trim().max(1000).nullable().optional(),

  status: z.enum(ProjectStatus).optional(),

  startDate: z.string().nullable().optional(),

  expectedEndDate: z.string().nullable().optional(),

  actualEndDate: z.string().nullable().optional(),

  deliveryAddress: z.string().trim().max(255).nullable().optional(),
  deliveryAddress2: z.string().trim().max(255).nullable().optional(),
  deliveryCity: z.string().trim().max(100).nullable().optional(),
  deliveryState: z.string().trim().max(100).nullable().optional(),
  deliveryPostalCode: z.string().trim().max(20).nullable().optional(),
  deliveryCountry: z.string().trim().max(100).nullable().optional(),

  contactName: z.string().trim().max(100).nullable().optional(),

  contactPhone: z.string().trim().max(20).nullable().optional(),

  contactEmail: z
    .string()
    .trim()
    .email("Invalid email format")
    .max(150)
    .nullable()
    .optional(),
});
