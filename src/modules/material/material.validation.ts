import { z } from "zod";
import {
  MaterialType,
  MaterialBrand,
  MaterialColor,
  MaterialFinish,
  MaterialUnit,
  GrainDirection,
} from "../../generated/browser.js";

const description = z.string().trim().max(500)
  .transform(value => value.replace(/\s+/g, " ") || null).nullish();
const dimension = z.number().positive().nullish();
export const createMaterialSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    type: z.enum(MaterialType),
    unit: z.enum(MaterialUnit),
    thickness: dimension,
    brand: z.enum(MaterialBrand, "Select a valid brand").nullish(),
    color: z.enum(MaterialColor, "Select a valid color").nullish(),
    finish: z.enum(MaterialFinish, "Select a valid finish").nullish(),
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

export type MaterialInput = z.infer<typeof createMaterialSchema>;
