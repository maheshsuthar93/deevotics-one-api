import { Router } from "express";
import * as controller from "./order.controller.js";

const router = Router();

// Collection
router.get("/", controller.getOrders);
router.post("/", controller.createOrder);

// Analytics
router.get("/analytics", controller.getOrderAnalytics);

// Order-specific resources
router.get("/optimizations/:orderId", controller.getOptimizationsByOrderId);
router.post("/:orderId/generate-pieces", controller.generatePiecesForOrder);

// Single order
router.get("/:id", controller.getOrderById);
router.put("/:id", controller.updateOrder);
router.delete("/:id", controller.deleteOrder);

router.get("/dropdown/:projectId", controller.getOrderDropdownOptions);

export default router;
