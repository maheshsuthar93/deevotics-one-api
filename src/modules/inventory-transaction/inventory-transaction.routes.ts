import { Router } from "express";
import * as controller from "./inventory-transaction.controller.js";

const router = Router();

router.get("/", controller.getInventoryTransactions);

router.get("/:id", controller.getInventoryTransactionById);

router.post("/", controller.createInventoryTransaction);

export default router;
