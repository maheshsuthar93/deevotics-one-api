import { Router } from "express";
import * as controller from "./shipment.controller.js";

const router = Router();

// Shipment CRUD
router.get("/", controller.getShipments);
router.get("/:id", controller.getShipmentById);
router.post("/", controller.createShipment);
router.put("/:id", controller.updateShipment);
router.delete("/:id", controller.deleteShipment);

// Package assignment
router.post("/:id/packages/:packageId", controller.assignPackageToShipment);

router.delete("/:id/packages/:packageId", controller.removePackageFromShipment);

// Shipment workflow
router.post("/:id/dispatch", controller.dispatchShipment);

router.post("/:id/in-transit", controller.markShipmentInTransit);

router.post("/:id/deliver", controller.deliverShipment);

export default router;
