import { z } from "zod";
import { loginSchema, platformAccountSchema } from "../auth/auth.validation.js";

export const changePasswordSchema = z.object({
  currentPassword: loginSchema.shape.password,
  newPassword: platformAccountSchema.shape.password,
}).refine(data => data.currentPassword !== data.newPassword, "Choose a different password");
export const companyParams = z.object({ companyId: z.string().uuid() });
