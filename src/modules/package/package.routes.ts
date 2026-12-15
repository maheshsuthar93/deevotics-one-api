import { prisma } from "../../config/prisma.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { Router } from "express";
import * as controller from "./package.controller.js";

// Package pieces are assigned through create/update using pieceIds[].
// Hardware remains separate because it has quantities and inventory.
const router = Router();
router.param("id", async (_req, res, next, id) => {
  const owned = await prisma.package.findFirst({
    where: { id, companyId: res.locals.authUser.companyId },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});

router.get("/", controller.getPackages);
router.post("/", controller.createPackage);
router.get("/:id", controller.getPackageById);
router.put("/:id", controller.updatePackage);
router.delete("/:id", controller.deletePackage);

router.post("/:id/hardware", controller.addPackageHardware);
router.put("/:id/hardware/:hardwareId", controller.updatePackageHardware);
router.delete("/:id/hardware/:hardwareId", controller.removePackageHardware);

router.post("/:id/pack", controller.packPackage);
router.post("/:id/load", controller.loadPackage);

export default router;
