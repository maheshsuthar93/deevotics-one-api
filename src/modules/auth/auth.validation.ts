import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("Invalid email").max(150),
  password: z.string().min(1, "Password is required").max(100),
});

export const platformAccountSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Invalid email").max(150),
  password: z.string().min(12, "Password must be at least 12 characters").max(100),
});

export type LoginData = z.infer<typeof loginSchema>;
