import { z } from "zod";
import { UserRole, UserStatus } from "../../generated/browser.js";

export const createUserSchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name cannot exceed 100 characters"),

  email: z
    .string("Email is required")
    .trim()
    .email("Invalid email")
    .max(150, "Email cannot exceed 150 characters"),

  password: z
    .string("Password is required")
    .min(6, "Password must be at least 6 characters")
    .max(100, "Password cannot exceed 100 characters"),

  role: z.enum(UserRole, "Role must be a valid role"),
  companyId: z.string().min(1).optional(),
  status: z.enum([UserStatus.ACTIVE, UserStatus.INACTIVE, UserStatus.SUSPENDED]).optional(),
}).strict();

export const updateUserSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100, "Name cannot exceed 100 characters")
    .optional(),

  email: z
    .string()
    .trim()
    .email("Invalid email")
    .max(150, "Email cannot exceed 150 characters")
    .optional(),

  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(100, "Password cannot exceed 100 characters")
    .optional(),

  role: z.enum(UserRole, "Role must be a valid role").optional(),

  status: z.enum(UserStatus).optional(),
}).strict();
