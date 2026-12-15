import { Router } from "express";
import * as controller from "./layout.controller.js";

const router = Router();
router.get("/", controller.getLayout);
router.get("/:id", controller.getLayoutById);
router.post("/", controller.createLayout);
router.put("/:id", controller.updateLayout);
router.delete("/:id", controller.deleteLayout);
router.post("/:id/generate-layout", controller.generateLayout);
export default router;
