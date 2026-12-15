import { z } from "zod";
import {
  OrderStatus,
  ShipmentStatus,
  AllocationStrategy,
} from "../../generated/browser.js";

const uuidSchema = z.string("Invalid UUID format");

export const createOrderSchema = z.object({
  deliveryDate: z.string().optional(),
  status: z.enum(OrderStatus).optional(),
  description: z.string().trim().optional(),
  shipmentStatus: z.enum(ShipmentStatus).optional(),
  allocationStrategy: z.enum(AllocationStrategy).optional(),
  customerId: z.string("Customer ID is required").uuid("Invalid customer ID"),
  projectId: z.string("Project ID is required").uuid("Invalid project ID"),
  companyId: z.string("Company ID is required").uuid("Invalid company ID"),
  factoryId: z.string("Factory ID is required").uuid("Invalid factory ID"),
});

export const updateOrderSchema = z
  .object({
    deliveryDate: z.string().optional(),
    status: z.enum(OrderStatus).optional(),
    description: z.string().trim().optional(),
    shipmentStatus: z.enum(ShipmentStatus).optional(),
    allocationStrategy: z.enum(AllocationStrategy).optional(),

    customerId: z.string().uuid("Invalid customer ID").optional(),
    projectId: z.string().uuid("Invalid project ID").optional(),
    factoryId: z.string().uuid("Invalid factory ID").optional(),
  })
  .refine(
    (data) => Object.keys(data).length > 0,
    "At least one field is required",
  );
