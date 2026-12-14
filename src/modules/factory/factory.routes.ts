import { Router } from "express";
import * as controller from "./factory.controller";

const router = Router();

router.get("/", controller.getFactories);
router.post("/", controller.createFactory);

router.get("/:id", controller.getFactoryById);
router.put("/:id", controller.updateFactory);
router.delete("/:id", controller.deleteFactory);

export default router;
