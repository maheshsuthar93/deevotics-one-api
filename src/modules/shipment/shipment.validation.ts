// user.validation.ts

import { z } from "zod";
import { ShipmentStatus } from "../../generated/browser.js";

export const createShipmentSchema = z.object({
  orderId: z.string(),
  driverId: z.string().optional(),
  status: z.enum(ShipmentStatus).optional(),
  dispatchDate: z.coerce.date().optional(),
  deliveryDate: z.coerce.date().optional(),

  deliveryAddress: z.string().optional(),
  deliveryAddress2: z.string().optional(),
  deliveryCity: z.string().optional(),
  deliveryState: z.string().optional(),
  deliveryPostalCode: z.string().optional(),
  deliveryCountry: z.string().optional(),
  deliveryInstructions: z.string().nullable().optional(),
});

export const updateShipmentSchema = z.object({
  orderId: z.string().optional(),
  driverId: z.string().optional(),
  status: z.enum(ShipmentStatus).optional(),
  dispatchDate: z.coerce.date().optional(),
  deliveryDate: z.coerce.date().optional(),

  deliveryAddress: z.string().optional(),
  deliveryAddress2: z.string().optional(),
  deliveryCity: z.string().optional(),
  deliveryState: z.string().optional(),
  deliveryPostalCode: z.string().optional(),
  deliveryCountry: z.string().optional(),
  deliveryInstructions: z.string().nullable().optional(),
});
