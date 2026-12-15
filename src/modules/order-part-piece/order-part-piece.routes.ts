import { Router } from "express";
import * as controller from "./order-part-piece.controller.js";

const router = Router();
router.get("/", controller.getPiecesByPartId);
router.get("/by-code/:pieceCode", controller.getPieceByCode);
router.get("/:id", controller.getPieceById);
router.post("/:partId", controller.createPiece);
router.put("/:id", controller.updatePiece);
//router.patch("/:id", controller.partialUpdatePiece);
router.delete("/:id", controller.deletePiece);
router.post("/generate/:partId", controller.generatePiecesForPart);
router.post(
  "/update-process-status/:pieceId",
  controller.updatePieceProcessStatusById,
);
router.get(
  "/order/:orderId/available-for-packaging",
  controller.getAvailablePiecesForPackaging,
);
export default router;
