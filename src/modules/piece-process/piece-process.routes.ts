import { Router } from "express";
import * as controller from "./piece-process.controller.js";

const router = Router();

router.get("/", controller.getPieceProcesses);
router.get("/:id", controller.getPieceProcessById);
router.post("/", controller.createPieceProcess);
router.delete("/:id", controller.deletePieceProcess);

export default router;
