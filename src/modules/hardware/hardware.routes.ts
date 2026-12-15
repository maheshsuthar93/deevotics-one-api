import { Router } from "express";
import * as controller from "./hardware.controller.js";

const router = Router();

router.get("/", controller.getHardwares);

router.get("/:id", controller.getHardwareById);

router.post("/", controller.createHardware);

router.put("/:id", controller.updateHardware);

router.delete("/:id", controller.deleteHardware);
router.get(
  "/warehouse/:warehouseId/available-for-packaging",
  controller.getAvailableHardwareForPackaging,
);
export default router;
