import { Router } from "express";
import * as controller from "./warehouse.controller.js";

const router = Router();

router.get("/", controller.getWarehouses);
router.get("/:id", controller.getWarehouseById);

router.post("/", controller.createWarehouse);

router.put("/:id", controller.updateWarehouse);

router.delete("/:id", controller.deleteWarehouse);

export default router;
