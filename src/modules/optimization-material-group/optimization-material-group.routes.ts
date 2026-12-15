import { prisma } from "../../config/prisma.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { Router } from "express";
import * as controller from "./optimization-material-group.controller.js";

const router = Router();
router.param("materialGroupId", async (_req, res, next, id) => {
  const owned = await prisma.optimizationMaterialGroup.findFirst({
    where: { id, optimization: { companyId: res.locals.authUser.companyId } },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});

router.get("/:materialGroupId", controller.getMaterialGroupById);
router.post("/:materialGroupId/run", controller.runOptimizationMaterialGroup);
router.put(
  "/:materialGroupId",
  controller.updateOptimizationMaterialGroupStatus,
);

export default router;
