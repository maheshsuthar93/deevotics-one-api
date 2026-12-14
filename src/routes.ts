import { Router } from "express";
import userRoutes from "./modules/user/user.routes";
import orderRoutes from "./modules/order/order.routes"; // Import order routes
import customerRoutes from "./modules/customer/customer.routes"; // Import customer routes
import projectRoutes from "./modules/project/project.routes"; // Import project routes
import driverRoutes from "./modules/driver/driver.routes"; // Import driver routes
import companyRoutes from "./modules/company/company.routes"; // Import company routes
import orderItemRoutes from "./modules/order-item/order-item.routes"; // Import order item routes
import orderItemPartRoutes from "./modules/order-item-part/order-item-part.routes"; // Import order item part routes
import orderPartPieceRoutes from "./modules/order-part-piece/order-part-piece.routes"; // Import order part piece routes
import pieceProcessTypeRoutes from "./modules/piece-process-type/piece-process-type.routes"; // Import piece process type routes
import pieceProcessRoutes from "./modules/piece-process/piece-process.routes"; // Import piece process routes
import warehouseRoutes from "./modules/warehouse/warehouse.routes"; // Import warehouse routes
import materialRoutes from "./modules/material/material.routes"; // Import material routes
import sheetRoutes from "./modules/sheet/sheet.routes"; // Import sheet routes
import hardwareRoutes from "./modules/hardware/hardware.routes"; // Import hardware routes
import packageRoutes from "./modules/package/package.routes"; // Import package routes
import shipmentRoutes from "./modules/shipment/shipment.routes"; // Import shipment routes
import inventoryBalanceRoutes from "./modules/inventory-balance/inventory-balance.routes"; // Import inventory balance routes
import inventoryTransactionRoutes from "./modules/inventory-transaction/inventory-transaction.routes"; // Import inventory transaction routes
import dashboardRoutes from "./modules/dashboard/dashboard.routes"; // Import dashboard routes
import optimizationRoutes from "./modules/optimization/optimization.routes"; // Import optimization routes
import optimizationMaterialGroupRoutes from "./modules/optimization-material-group/optimization-material-group.routes"; // Import optimization material group routes
import optimizationSheetRoutes from "./modules/optimization-sheet/optimization-sheet.routes"; // Import optimization sheet routes
import optimizationLayoutRoutes from "./modules/optimization-layout/optimization-layout.routes"; // Import optimization layout routes
import factoryRoutes from "./modules/factory/factory.routes"; // Import factory routes
import machineRoutes from "./modules/machine/machine.routes";
import authRoutes from "./modules/auth/auth.routes";
import { authenticate } from "./modules/auth/auth.middleware";
import { authorizeModule } from "./middleware/authorization";
import subscriptionRoutes from "./modules/subscription/subscription.routes";
import platformRoutes from "./modules/platform/platform.routes";
import { sendResponse } from "./utils/apiResponse";
const router = Router();
router.use("/platform", platformRoutes);

// Login is the only public API endpoint. All subsequent module routes require
// a valid bearer token.
router.use("/auth", authRoutes);
router.use(authenticate);
router.use("/company/subscription", (_req, res, next) => {
  if (res.locals.authUser.role !== "ADMIN") return sendResponse(res, 403, "Company Admin access required");
  next();
});
router.use("/", subscriptionRoutes);
router.use("/users", authorizeModule("users"), userRoutes);
router.use("/orders", authorizeModule("orders"), orderRoutes);
router.use("/customers", authorizeModule("customers"), customerRoutes);
router.use("/projects", authorizeModule("projects"), projectRoutes);
router.use("/drivers", authorizeModule("warehouses"), driverRoutes);
router.use("/companies", authorizeModule("companies"), companyRoutes);
router.use("/order-items", authorizeModule("orders"), orderItemRoutes);
router.use("/order-item-parts", authorizeModule("orders"), orderItemPartRoutes);
router.use("/order-part-pieces", authorizeModule("production"), orderPartPieceRoutes);
router.use("/piece-process-types", authorizeModule("production"), pieceProcessTypeRoutes);
router.use("/piece-processes", authorizeModule("production"), pieceProcessRoutes);
router.use("/warehouses", authorizeModule("warehouses"), warehouseRoutes);
router.use("/materials", authorizeModule("inventory"), materialRoutes);
router.use("/sheets", authorizeModule("inventory"), sheetRoutes);
router.use("/hardwares", authorizeModule("inventory"), hardwareRoutes);
router.use("/packages", authorizeModule("shipments"), packageRoutes);
router.use("/shipments", authorizeModule("shipments"), shipmentRoutes);
router.use("/inventory-balances", authorizeModule("inventory"), inventoryBalanceRoutes);
router.use("/inventory-transactions", authorizeModule("inventory"), inventoryTransactionRoutes);
router.use("/dashboard", authorizeModule("dashboard"), dashboardRoutes);
router.use("/optimizations", authorizeModule("production"), optimizationRoutes);
router.use("/optimization-material-groups", authorizeModule("production"), optimizationMaterialGroupRoutes);
router.use("/optimization-sheets", authorizeModule("production"), optimizationSheetRoutes);
router.use("/optimization-layouts", authorizeModule("production"), optimizationLayoutRoutes);
router.use("/factories", authorizeModule("factories"), factoryRoutes);
router.use("/machines", authorizeModule("factories"), machineRoutes);
export default router;
