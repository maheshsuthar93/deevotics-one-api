import { z } from "zod";
import {
  MaterialType,
  MaterialUnit,
  GrainDirection,
} from "../../generated/browser.js";

const description = z.string().trim().max(500).nullish();
const dimension = z.number().positive().nullish();
export const createMaterialSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    type: z.enum(MaterialType),
    unit: z.enum(MaterialUnit),
    thickness: dimension,
    brand: description,
    color: description,
    finish: description,
    designCode: description,
    specification: description,
    defaultWidth: dimension,
    defaultHeight: dimension,
    grainDirection: z.enum(GrainDirection).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((m) => m.unit === "KG" || !!m.thickness, {
    message: "Thickness in mm is required for sheet materials",
    path: ["thickness"],
  });
export const updateMaterialSchema = createMaterialSchema;
