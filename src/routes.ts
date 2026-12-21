import {companyAccess} from "./modules/subscription/subscription.service.js";
import quotationRoutes from "./modules/quotation/quotation.routes.js";
import { Router } from "express";
import userRoutes from "./modules/user/user.routes.js";
import orderRoutes from "./modules/order/order.routes.js"; // Import order routes
import customerRoutes from "./modules/customer/customer.routes.js"; // Import customer routes
import projectRoutes from "./modules/project/project.routes.js"; // Import project routes
import driverRoutes from "./modules/driver/driver.routes.js"; // Import driver routes
import companyRoutes from "./modules/company/company.routes.js"; // Import company routes
import orderItemRoutes from "./modules/order-item/order-item.routes.js"; // Import order item routes
import orderItemPartRoutes from "./modules/order-item-part/order-item-part.routes.js"; // Import order item part routes
import orderPartPieceRoutes from "./modules/order-part-piece/order-part-piece.routes.js"; // Import order part piece routes
import pieceProcessTypeRoutes from "./modules/piece-process-type/piece-process-type.routes.js"; // Import piece process type routes
import pieceProcessRoutes from "./modules/piece-process/piece-process.routes.js"; // Import piece process routes
import warehouseRoutes from "./modules/warehouse/warehouse.routes.js"; // Import warehouse routes
import materialRoutes from "./modules/material/material.routes.js"; // Import material routes
import sheetRoutes from "./modules/sheet/sheet.routes.js"; // Import sheet routes
import hardwareRoutes from "./modules/hardware/hardware.routes.js"; // Import hardware routes
import packageRoutes from "./modules/package/package.routes.js"; // Import package routes
import shipmentRoutes from "./modules/shipment/shipment.routes.js"; // Import shipment routes
import inventoryBalanceRoutes from "./modules/inventory-balance/inventory-balance.routes.js"; // Import inventory balance routes
import inventoryTransactionRoutes from "./modules/inventory-transaction/inventory-transaction.routes.js"; // Import inventory transaction routes
import dashboardRoutes from "./modules/dashboard/dashboard.routes.js"; // Import dashboard routes
import optimizationRoutes from "./modules/optimization/optimization.routes.js"; // Import optimization routes
import optimizationMaterialGroupRoutes from "./modules/optimization-material-group/optimization-material-group.routes.js"; // Import optimization material group routes
import optimizationSheetRoutes from "./modules/optimization-sheet/optimization-sheet.routes.js"; // Import optimization sheet routes
import optimizationLayoutRoutes from "./modules/optimization-layout/optimization-layout.routes.js"; // Import optimization layout routes
import factoryRoutes from "./modules/factory/factory.routes.js"; // Import factory routes
import machineRoutes from "./modules/machine/machine.routes.js";
import authRoutes from "./modules/auth/auth.routes.js";
import { authenticate } from "./modules/auth/auth.middleware.js";
import { authorizeModule } from "./middleware/authorization.js";
import subscriptionRoutes from "./modules/subscription/subscription.routes.js";
import platformRoutes from "./modules/platform/platform.routes.js";
import { sendResponse } from "./utils/apiResponse.js";
const router = Router();
router.use("/platform", platformRoutes);

// Login is the only public API endpoint. All subsequent module routes require
// a valid bearer token.
router.use("/auth", authRoutes);
router.use(authenticate);
router.get("/company/access",async (_req,res)=>{
 try{sendResponse(res,200,"Company access",await companyAccess(res.locals.authUser.companyId));}
 catch{sendResponse(res,503,"Unable to verify subscription");}
});
router.use("/company/subscription", (_req, res, next) => {
  if (res.locals.authUser.role !== "ADMIN") return sendResponse(res, 403, "Company Admin access required");
  next();
});
router.use("/", subscriptionRoutes);
router.use("/users", authorizeModule("users"), userRoutes);
router.use("/quotations", authorizeModule("quotations"), quotationRoutes);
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
