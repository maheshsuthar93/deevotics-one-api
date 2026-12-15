import { Router } from "express";
import * as controller from "./inventory-balance.controller.js";

const router = Router();

router.get("/", controller.getInventoryBalances);

router.get("/analytics", controller.getInventoryAnalytics);

router.get("/:id", controller.getInventoryBalanceById);

export default router;
