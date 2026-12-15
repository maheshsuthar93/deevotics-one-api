import { z } from "zod";
import { DriverStatus, VehicleType } from "../../generated/browser.js";

export const createDriverSchema = z.object({
  name: z
    .string("Name is required")
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100),

  phone: z
    .string("Phone is required")
    .trim()
    .min(5, "Invalid phone number")
    .max(20),

  email: z.string().trim().email("Invalid email").max(150).optional(),

  licenseNo: z.string("License number is required").trim().min(2).max(50),

  vehicleNumber: z.string("Vehicle number is required").trim().min(2).max(30),

  vehicleType: z.enum(VehicleType, "Invalid vehicle type"),

  status: z.enum(DriverStatus).optional(),
});

export const updateDriverSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(100)
    .optional(),

  phone: z.string().trim().min(5, "Invalid phone number").max(20).optional(),

  email: z.string().trim().email("Invalid email").max(150).optional(),

  licenseNo: z.string().trim().min(2).max(50).optional(),

  vehicleNumber: z.string().trim().min(2).max(30).optional(),

  vehicleType: z.enum(VehicleType, "Invalid vehicle type").optional(),

  status: z.enum(DriverStatus).optional(),
});
