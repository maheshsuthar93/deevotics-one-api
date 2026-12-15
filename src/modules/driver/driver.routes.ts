import { Router } from "express";
import * as controller from "./driver.controller.js";

const router = Router();

router.get("/", controller.getDrivers);

router.get("/:id", controller.getDriverById);

router.post("/", controller.createDriver);

router.put("/:id", controller.updateDriver);

router.delete("/:id", controller.deleteDriver);

export default router;
