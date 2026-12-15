import { prisma } from "../../config/prisma.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { Router } from "express";
import * as controller from "./optimization-layout.controller.js";

const router = Router();
router.param("layoutId", async (_req, res, next, id) => {
  const owned = await prisma.optimizationLayout.findFirst({
    where: {
      id,
      materialGroup: {
        optimization: { companyId: res.locals.authUser.companyId },
      },
    },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});

router.get("/:layoutId", controller.getOptimizationLayoutById);
router.post("/:layoutId/select", controller.selectOptimizationLayout);
router.post("/:layoutId/cancel", controller.cancelOptimizationLayout);
router.post(
  "/:layoutId/start-production",
  controller.startOptimizationProduction,
);
router.post(
  "/:layoutId/complete-production",
  controller.completeOptimizationProduction,
);
export default router;
