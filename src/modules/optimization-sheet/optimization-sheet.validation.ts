// user.validation.ts

import { z } from "zod";

export const createOptimizationSchema = z.object({
  orderId: z.string("orderId is required"),
});
