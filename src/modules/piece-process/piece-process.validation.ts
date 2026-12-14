// user.validation.ts

import { z } from "zod";

export const createPieceProcessSchema = z.object({
  pieceId: z.string("Piece ID is required").min(1),
  processTypeId: z.string("Process type ID is required").min(1),
});

export const updatePieceProcessSchema = z.object({
  remarks: z.string().max(1000).optional(),
  machineId: z.string().max(255).optional(),
  operatorId: z.string().max(255).optional(),
});
