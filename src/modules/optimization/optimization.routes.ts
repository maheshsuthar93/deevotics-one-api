import { prisma } from "../../config/prisma.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { Router } from "express";
import * as controller from "./optimization.controller.js";

const router = Router();
router.param("id", async (_req, res, next, id) => {
  const owned = await prisma.optimization.findFirst({
    where: { id, companyId: res.locals.authUser.companyId },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});
router.param("optimizationId", async (_req, res, next, id) => {
  const owned = await prisma.optimization.findFirst({
    where: { id, companyId: res.locals.authUser.companyId },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});
router.param("orderId", async (_req, res, next, id) => {
  const owned = await prisma.order.findFirst({
    where: { id, companyId: res.locals.authUser.companyId },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});
router.param("remainingAreaId", async (_req, res, next, id) => {
  const owned = await prisma.optimizationRemainingArea.findFirst({
    where: {
      id,
      optimizationSheet: {
        layout: {
          materialGroup: {
            optimization: { companyId: res.locals.authUser.companyId },
          },
        },
      },
    },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});

router.post("/", controller.createOptimization);

router.get("/order/:orderId", controller.getOptimizationsByOrderId);

router.get("/:id", controller.getOptimizationById);

router.get(
  "/:optimizationId/material-groups",
  controller.getMaterialGroupsByOptimizationId,
);

router.patch(
  "/remaining-areas/:remainingAreaId/classify",
  controller.classifyRemainingArea,
);

export default router;
