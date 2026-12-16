import { Router } from "express";
import * as controller from "./sheet.controller.js";

const router = Router();

/**
 * Sheet queries
 */
router.get("/", controller.getSheets);
router.get("/:id", controller.getSheetById);

/**
 * Create physical sheets
 */
router.post("/full", controller.createFullSheet);

router.post("/manual-offcuts", controller.registerOffcuts);

router.post("/offcut", controller.createOffcutSheet);

/**
 * Sheet lifecycle
 */
router.post("/:id/reserve", controller.reserveSheet);

router.post("/:id/release", controller.releaseSheet);

router.post("/:id/start-production", controller.startProduction);

router.post("/:id/consume", controller.consumeSheet);

router.post("/:id/scrap", controller.scrapSheet);

router.post("/:id/transfer", controller.transferSheet);

export default router;
