import { prisma } from "../../config/prisma.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { Router } from "express";
import * as controller from "./optimization-sheet.controller.js";

const router = Router();
router.param("sheetId", async (_req, res, next, id) => {
  const owned = await prisma.optimizationSheet.findFirst({
    where: {
      id,
      layout: {
        materialGroup: {
          optimization: { companyId: res.locals.authUser.companyId },
        },
      },
    },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});

router.get("/:sheetId", controller.getOptimizationSheetById);

export default router;
