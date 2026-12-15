import { Router } from "express";
import * as controller from "./dashboard.controller.js";

const router = Router();
router.get("/analytics", controller.getDashboardAnalytics);
router.get("/orders", controller.getOrders);

export default router;
