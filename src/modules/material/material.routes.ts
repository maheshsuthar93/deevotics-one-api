import { Router } from "express";
import * as controller from "./material.controller.js";

const router = Router();
router.get("/metadata", controller.getMaterialMetadata);
router.get("/dropdown", controller.getMaterialDropdownOptions);
router.get("/", controller.getMaterials);
router.get("/:id", controller.getMaterialById);
router.post("/", controller.createMaterial);
router.put("/:id", controller.updateMaterial);
router.delete("/:id", controller.deleteMaterial);

export default router;
