import { Router } from "express";
import * as controller from "./machine.controller.js";

const router = Router();

router.get("/", controller.getMachines);
router.get("/:id", controller.getMachineById);
router.post("/", controller.createMachine);
router.put("/:id", controller.updateMachine);
router.delete("/:id", controller.deactivateMachine);

export default router;
