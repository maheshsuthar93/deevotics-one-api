-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'INACTIVE', 'DELETED');

-- CreateEnum
CREATE TYPE "CustomerStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "OptimizationStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OptimizationMaterialGroupStatus" AS ENUM ('READY', 'OPTIMIZING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "OptimizationLayoutStatus" AS ENUM ('GENERATED', 'SELECTED', 'IN_PRODUCTION', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RemainingAreaStatus" AS ENUM ('PENDING', 'OFFCUT', 'SCRAP');

-- CreateEnum
CREATE TYPE "GrainDirection" AS ENUM ('NONE', 'LENGTH', 'WIDTH');

-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('PLANNING', 'IN_PROGRESS', 'COMPLETED', 'ON_HOLD', 'CANCELLED');

-- CreateEnum
CREATE TYPE "WarehouseStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'UNDER_MAINTENANCE');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'SALES');

-- CreateEnum
CREATE TYPE "DriverStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ON_LEAVE');

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('BIKE', 'SCOOTER', 'CAR', 'PICKUP', 'TRUCK', 'TEMPO');

-- CreateEnum
CREATE TYPE "InventoryTransactionType" AS ENUM ('PURCHASE_IN', 'PRODUCTION_OUT', 'TRANSFER_IN', 'TRANSFER_OUT', 'PACKAGE_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'RETURN_IN', 'DAMAGE_OUT', 'RESERVE', 'RELEASE');

-- CreateEnum
CREATE TYPE "MaterialType" AS ENUM ('MDF', 'HDHMR', 'PLYWOOD', 'PARTICLE_BOARD', 'LAMINATE', 'ACRYLIC', 'ALUMINIUM', 'GLASS', 'MIRROR', 'OTHER');

-- CreateEnum
CREATE TYPE "MaterialUnit" AS ENUM ('SHEET', 'SQM', 'SQFT', 'KG');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('DRAFT', 'APPROVED', 'IN_PRODUCTION', 'COMPLETED', 'SHIPPED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AllocationStrategy" AS ENUM ('AUTO', 'OFFCUT_ONLY', 'FULL_SHEET_ONLY');

-- CreateEnum
CREATE TYPE "ProcessStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "SheetStatus" AS ENUM ('PENDING', 'AVAILABLE', 'RESERVED', 'IN_PRODUCTION', 'USED', 'SCRAPPED');

-- CreateEnum
CREATE TYPE "SheetType" AS ENUM ('FULL', 'OFFCUT');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('PENDING', 'DISPATCHED', 'IN_TRANSIT', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PackageStatus" AS ENUM ('PACKING', 'PACKED', 'LOADED');

-- CreateEnum
CREATE TYPE "HardwareType" AS ENUM ('HINGE', 'HANDLE', 'CHANNEL', 'LOCK', 'SCREW', 'CONNECTOR', 'GAS_SPRING', 'OTHER');

-- CreateEnum
CREATE TYPE "HardwareUnit" AS ENUM ('PCS', 'BOX', 'PACK', 'SET', 'PAIR', 'METER', 'KG');

-- CreateEnum
CREATE TYPE "MachineType" AS ENUM ('CNC', 'PANEL_SAW', 'EDGE_BANDER', 'DRILLING', 'OTHER');

-- CreateEnum
CREATE TYPE "InventoryReferenceType" AS ENUM ('PURCHASE_ORDER', 'OPTIMIZATION', 'OPTIMIZATION_LAYOUT', 'ORDER', 'PACKAGE', 'SHIPMENT', 'TRANSFER', 'STOCK_COUNT');

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "serviceType" TEXT,
    "ownerName" TEXT,
    "ownerEmail" TEXT,
    "ownerPhone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Factory" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "kerf" DOUBLE PRECISION NOT NULL DEFAULT 4.0,
    "companyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Factory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "status" "CustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "companyId" TEXT NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Driver" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "licenseNo" TEXT NOT NULL,
    "vehicleNumber" TEXT NOT NULL,
    "vehicleType" "VehicleType" NOT NULL,
    "status" "DriverStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL,

    CONSTRAINT "Driver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryBalance" (
    "id" TEXT NOT NULL,
    "materialId" TEXT,
    "hardwareId" TEXT,
    "warehouseId" TEXT NOT NULL,
    "onHand" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reserved" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "minStock" INTEGER DEFAULT 0,

    CONSTRAINT "InventoryBalance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryTransaction" (
    "id" TEXT NOT NULL,
    "materialId" TEXT,
    "warehouseId" TEXT NOT NULL,
    "hardwareId" TEXT,
    "quantityChange" DOUBLE PRECISION NOT NULL,
    "transactionType" "InventoryTransactionType" NOT NULL,
    "notes" TEXT,
    "referenceType" "InventoryReferenceType",
    "referenceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Optimization" (
    "id" TEXT NOT NULL,
    "optimizationNo" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "OptimizationStatus" NOT NULL DEFAULT 'DRAFT',
    "kerf" DOUBLE PRECISION NOT NULL DEFAULT 4.0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Optimization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptimizationMaterialGroup" (
    "id" TEXT NOT NULL,
    "optimizationId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "status" "OptimizationMaterialGroupStatus" NOT NULL DEFAULT 'READY',

    CONSTRAINT "OptimizationMaterialGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptimizationPiece" (
    "id" TEXT NOT NULL,
    "materialGroupId" TEXT NOT NULL,
    "pieceId" TEXT NOT NULL,

    CONSTRAINT "OptimizationPiece_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptimizationLayout" (
    "id" TEXT NOT NULL,
    "materialGroupId" TEXT NOT NULL,
    "status" "OptimizationLayoutStatus" NOT NULL DEFAULT 'GENERATED',
    "efficiencyPercent" DECIMAL(65,30),
    "totalWasteArea" DECIMAL(65,30),
    "totalSheetArea" DECIMAL(65,30),
    "sheetCount" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OptimizationLayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptimizationSheet" (
    "id" TEXT NOT NULL,
    "layoutId" TEXT NOT NULL,
    "sheetId" TEXT,
    "sheetNo" INTEGER NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OptimizationSheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptimizationLayoutItem" (
    "id" TEXT NOT NULL,
    "optimizationSheetId" TEXT NOT NULL,
    "optimizationPieceId" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "rotated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OptimizationLayoutItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OptimizationRemainingArea" (
    "id" TEXT NOT NULL,
    "optimizationSheetId" TEXT NOT NULL,
    "x" DOUBLE PRECISION NOT NULL,
    "y" DOUBLE PRECISION NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "status" "RemainingAreaStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OptimizationRemainingArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Material" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" "MaterialType" NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "thickness" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "unit" "MaterialUnit" NOT NULL,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL,
    "itemNumber" INTEGER NOT NULL,
    "orderId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "allocationStrategy" "AllocationStrategy" NOT NULL DEFAULT 'AUTO',
    "overallWidth" DOUBLE PRECISION,
    "overallHeight" DOUBLE PRECISION,
    "overallDepth" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderPart" (
    "id" TEXT NOT NULL,
    "partNumber" INTEGER NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "thickness" DOUBLE PRECISION NOT NULL,
    "rotatable" BOOLEAN NOT NULL DEFAULT true,
    "grainDirection" "GrainDirection",
    "edgeBandTop" DOUBLE PRECISION,
    "edgeBandBottom" DOUBLE PRECISION,
    "edgeBandLeft" DOUBLE PRECISION,
    "edgeBandRight" DOUBLE PRECISION,
    "grain" BOOLEAN NOT NULL DEFAULT false,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "materialId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderNumber" INTEGER NOT NULL,
    "orderCode" TEXT NOT NULL,
    "deliveryDate" TIMESTAMP(3),
    "status" "OrderStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "customerId" TEXT NOT NULL,
    "projectId" TEXT,
    "companyId" TEXT NOT NULL,
    "factoryId" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PieceProcess" (
    "id" TEXT NOT NULL,
    "pieceId" TEXT NOT NULL,
    "processTypeId" TEXT NOT NULL,
    "remarks" TEXT,
    "machineId" TEXT,
    "operatorId" TEXT,
    "status" "ProcessStatus" NOT NULL DEFAULT 'PENDING',
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "PieceProcess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessType" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sequenceOrder" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ProcessType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Piece" (
    "id" TEXT NOT NULL,
    "pieceNumber" INTEGER NOT NULL,
    "pieceCode" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "thickness" DOUBLE PRECISION NOT NULL,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "partId" TEXT NOT NULL,
    "barcode" TEXT,
    "qrCode" TEXT,
    "rotatable" BOOLEAN NOT NULL DEFAULT true,
    "grainDirection" "GrainDirection",
    "edgeBandTop" DOUBLE PRECISION,
    "edgeBandBottom" DOUBLE PRECISION,
    "edgeBandLeft" DOUBLE PRECISION,
    "edgeBandRight" DOUBLE PRECISION,

    CONSTRAINT "Piece_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Project" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "customerId" TEXT NOT NULL,
    "status" "ProjectStatus" NOT NULL DEFAULT 'PLANNING',
    "startDate" TIMESTAMP(3),
    "expectedEndDate" TIMESTAMP(3),
    "actualEndDate" TIMESTAMP(3),
    "deliveryAddress" TEXT,
    "deliveryAddress2" TEXT,
    "deliveryCity" TEXT,
    "deliveryState" TEXT,
    "deliveryPostalCode" TEXT,
    "deliveryCountry" TEXT DEFAULT 'India',
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL,

    CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sheet" (
    "id" TEXT NOT NULL,
    "sheetCode" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "grainDirection" "GrainDirection" NOT NULL DEFAULT 'NONE',
    "type" "SheetType" NOT NULL,
    "status" "SheetStatus" NOT NULL DEFAULT 'AVAILABLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "parentId" TEXT,

    CONSTRAINT "Sheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Shipment" (
    "id" TEXT NOT NULL,
    "shipmentNo" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "driverId" TEXT,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'PENDING',
    "dispatchDate" TIMESTAMP(3),
    "deliveryDate" TIMESTAMP(3),
    "deliveryAddress" TEXT,
    "deliveryAddress2" TEXT,
    "deliveryCity" TEXT,
    "deliveryState" TEXT,
    "deliveryPostalCode" TEXT,
    "deliveryCountry" TEXT,
    "deliveryInstructions" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Package" (
    "id" TEXT NOT NULL,
    "packageNumber" INTEGER NOT NULL,
    "packageCode" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "weight" DOUBLE PRECISION,
    "length" DOUBLE PRECISION,
    "width" DOUBLE PRECISION,
    "height" DOUBLE PRECISION,
    "status" "PackageStatus" NOT NULL DEFAULT 'PACKING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "orderId" TEXT NOT NULL,
    "shipmentId" TEXT,

    CONSTRAINT "Package_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyCodeCounter" (
    "companyId" TEXT NOT NULL,
    "codeType" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CompanyCodeCounter_pkey" PRIMARY KEY ("companyId","codeType")
);

-- CreateTable
CREATE TABLE "PackageItem" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "pieceId" TEXT NOT NULL,

    CONSTRAINT "PackageItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PackageHardware" (
    "id" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "hardwareId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "PackageHardware_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warehouse" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "status" "WarehouseStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "contactName" TEXT,
    "contactPhone" TEXT,
    "contactEmail" TEXT,
    "companyId" TEXT NOT NULL,
    "factoryId" TEXT NOT NULL,

    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Hardware" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" "HardwareType" NOT NULL,
    "unit" "HardwareUnit" NOT NULL,
    "brand" TEXT,
    "finish" TEXT,
    "specification" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "companyId" TEXT NOT NULL,

    CONSTRAINT "Hardware_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Machine" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "type" "MachineType" NOT NULL,
    "kerf" DOUBLE PRECISION,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "factoryId" TEXT NOT NULL,

    CONSTRAINT "Machine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Factory_companyId_idx" ON "Factory"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Factory_companyId_name_key" ON "Factory"("companyId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Factory_id_companyId_key" ON "Factory"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Customer_id_companyId_key" ON "Customer"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryBalance_materialId_warehouseId_key" ON "InventoryBalance"("materialId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryBalance_hardwareId_warehouseId_key" ON "InventoryBalance"("hardwareId", "warehouseId");

-- CreateIndex
CREATE INDEX "InventoryTransaction_materialId_createdAt_idx" ON "InventoryTransaction"("materialId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryTransaction_hardwareId_createdAt_idx" ON "InventoryTransaction"("hardwareId", "createdAt");

-- CreateIndex
CREATE INDEX "InventoryTransaction_referenceType_referenceId_idx" ON "InventoryTransaction"("referenceType", "referenceId");

-- CreateIndex
CREATE INDEX "Optimization_companyId_idx" ON "Optimization"("companyId");

-- CreateIndex
CREATE INDEX "Optimization_orderId_idx" ON "Optimization"("orderId");

-- CreateIndex
CREATE INDEX "Optimization_status_idx" ON "Optimization"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Optimization_companyId_optimizationNo_key" ON "Optimization"("companyId", "optimizationNo");

-- CreateIndex
CREATE INDEX "OptimizationMaterialGroup_materialId_idx" ON "OptimizationMaterialGroup"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "OptimizationMaterialGroup_optimizationId_materialId_key" ON "OptimizationMaterialGroup"("optimizationId", "materialId");

-- CreateIndex
CREATE INDEX "OptimizationPiece_pieceId_idx" ON "OptimizationPiece"("pieceId");

-- CreateIndex
CREATE UNIQUE INDEX "OptimizationPiece_materialGroupId_pieceId_key" ON "OptimizationPiece"("materialGroupId", "pieceId");

-- CreateIndex
CREATE INDEX "OptimizationLayout_materialGroupId_idx" ON "OptimizationLayout"("materialGroupId");

-- CreateIndex
CREATE INDEX "OptimizationLayout_status_idx" ON "OptimizationLayout"("status");

-- CreateIndex
CREATE UNIQUE INDEX "OptimizationSheet_sheetId_key" ON "OptimizationSheet"("sheetId");

-- CreateIndex
CREATE INDEX "OptimizationSheet_layoutId_idx" ON "OptimizationSheet"("layoutId");

-- CreateIndex
CREATE INDEX "OptimizationLayoutItem_optimizationPieceId_idx" ON "OptimizationLayoutItem"("optimizationPieceId");

-- CreateIndex
CREATE UNIQUE INDEX "OptimizationLayoutItem_optimizationSheetId_optimizationPiec_key" ON "OptimizationLayoutItem"("optimizationSheetId", "optimizationPieceId");

-- CreateIndex
CREATE INDEX "OptimizationRemainingArea_optimizationSheetId_idx" ON "OptimizationRemainingArea"("optimizationSheetId");

-- CreateIndex
CREATE INDEX "Material_companyId_type_idx" ON "Material"("companyId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "Material_companyId_code_key" ON "Material"("companyId", "code");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderItem_orderId_itemNumber_key" ON "OrderItem"("orderId", "itemNumber");

-- CreateIndex
CREATE INDEX "OrderPart_orderItemId_idx" ON "OrderPart"("orderItemId");

-- CreateIndex
CREATE INDEX "OrderPart_materialId_idx" ON "OrderPart"("materialId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderPart_orderItemId_partNumber_key" ON "OrderPart"("orderItemId", "partNumber");

-- CreateIndex
CREATE INDEX "Order_companyId_idx" ON "Order"("companyId");

-- CreateIndex
CREATE INDEX "Order_factoryId_idx" ON "Order"("factoryId");

-- CreateIndex
CREATE INDEX "Order_customerId_idx" ON "Order"("customerId");

-- CreateIndex
CREATE INDEX "Order_status_idx" ON "Order"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Order_companyId_orderNumber_key" ON "Order"("companyId", "orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Order_companyId_orderCode_key" ON "Order"("companyId", "orderCode");

-- CreateIndex
CREATE UNIQUE INDEX "PieceProcess_pieceId_processTypeId_key" ON "PieceProcess"("pieceId", "processTypeId");

-- CreateIndex
CREATE INDEX "ProcessType_companyId_idx" ON "ProcessType"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessType_companyId_name_key" ON "ProcessType"("companyId", "name");

-- CreateIndex
CREATE INDEX "Piece_companyId_idx" ON "Piece"("companyId");

-- CreateIndex
CREATE INDEX "Piece_partId_idx" ON "Piece"("partId");

-- CreateIndex
CREATE UNIQUE INDEX "Piece_partId_pieceNumber_key" ON "Piece"("partId", "pieceNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Piece_companyId_pieceCode_key" ON "Piece"("companyId", "pieceCode");

-- CreateIndex
CREATE INDEX "Sheet_companyId_idx" ON "Sheet"("companyId");

-- CreateIndex
CREATE INDEX "Sheet_companyId_status_idx" ON "Sheet"("companyId", "status");

-- CreateIndex
CREATE INDEX "Sheet_materialId_idx" ON "Sheet"("materialId");

-- CreateIndex
CREATE INDEX "Sheet_warehouseId_idx" ON "Sheet"("warehouseId");

-- CreateIndex
CREATE INDEX "Sheet_status_idx" ON "Sheet"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Sheet_companyId_sheetCode_key" ON "Sheet"("companyId", "sheetCode");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orderId_key" ON "Shipment"("orderId");

-- CreateIndex
CREATE INDEX "Shipment_companyId_idx" ON "Shipment"("companyId");

-- CreateIndex
CREATE INDEX "Shipment_status_idx" ON "Shipment"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_companyId_shipmentNo_key" ON "Shipment"("companyId", "shipmentNo");

-- CreateIndex
CREATE INDEX "Package_companyId_idx" ON "Package"("companyId");

-- CreateIndex
CREATE INDEX "Package_shipmentId_idx" ON "Package"("shipmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Package_companyId_packageCode_key" ON "Package"("companyId", "packageCode");

-- CreateIndex
CREATE UNIQUE INDEX "Package_orderId_packageNumber_key" ON "Package"("orderId", "packageNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PackageItem_pieceId_key" ON "PackageItem"("pieceId");

-- CreateIndex
CREATE INDEX "PackageItem_packageId_idx" ON "PackageItem"("packageId");

-- CreateIndex
CREATE INDEX "PackageHardware_hardwareId_idx" ON "PackageHardware"("hardwareId");

-- CreateIndex
CREATE UNIQUE INDEX "PackageHardware_packageId_hardwareId_key" ON "PackageHardware"("packageId", "hardwareId");

-- CreateIndex
CREATE INDEX "Warehouse_companyId_idx" ON "Warehouse"("companyId");

-- CreateIndex
CREATE INDEX "Warehouse_factoryId_idx" ON "Warehouse"("factoryId");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_factoryId_name_key" ON "Warehouse"("factoryId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Hardware_companyId_code_key" ON "Hardware"("companyId", "code");

-- CreateIndex
CREATE INDEX "Machine_factoryId_type_idx" ON "Machine"("factoryId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "Machine_factoryId_code_key" ON "Machine"("factoryId", "code");

-- AddForeignKey
ALTER TABLE "Factory" ADD CONSTRAINT "Factory_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Driver" ADD CONSTRAINT "Driver_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryBalance" ADD CONSTRAINT "InventoryBalance_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryBalance" ADD CONSTRAINT "InventoryBalance_hardwareId_fkey" FOREIGN KEY ("hardwareId") REFERENCES "Hardware"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryBalance" ADD CONSTRAINT "InventoryBalance_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_hardwareId_fkey" FOREIGN KEY ("hardwareId") REFERENCES "Hardware"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Optimization" ADD CONSTRAINT "Optimization_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Optimization" ADD CONSTRAINT "Optimization_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationMaterialGroup" ADD CONSTRAINT "OptimizationMaterialGroup_optimizationId_fkey" FOREIGN KEY ("optimizationId") REFERENCES "Optimization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationMaterialGroup" ADD CONSTRAINT "OptimizationMaterialGroup_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationPiece" ADD CONSTRAINT "OptimizationPiece_materialGroupId_fkey" FOREIGN KEY ("materialGroupId") REFERENCES "OptimizationMaterialGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationPiece" ADD CONSTRAINT "OptimizationPiece_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "Piece"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationLayout" ADD CONSTRAINT "OptimizationLayout_materialGroupId_fkey" FOREIGN KEY ("materialGroupId") REFERENCES "OptimizationMaterialGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationSheet" ADD CONSTRAINT "OptimizationSheet_layoutId_fkey" FOREIGN KEY ("layoutId") REFERENCES "OptimizationLayout"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationSheet" ADD CONSTRAINT "OptimizationSheet_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "Sheet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationLayoutItem" ADD CONSTRAINT "OptimizationLayoutItem_optimizationSheetId_fkey" FOREIGN KEY ("optimizationSheetId") REFERENCES "OptimizationSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationLayoutItem" ADD CONSTRAINT "OptimizationLayoutItem_optimizationPieceId_fkey" FOREIGN KEY ("optimizationPieceId") REFERENCES "OptimizationPiece"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OptimizationRemainingArea" ADD CONSTRAINT "OptimizationRemainingArea_optimizationSheetId_fkey" FOREIGN KEY ("optimizationSheetId") REFERENCES "OptimizationSheet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPart" ADD CONSTRAINT "OrderPart_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPart" ADD CONSTRAINT "OrderPart_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_companyId_fkey" FOREIGN KEY ("customerId", "companyId") REFERENCES "Customer"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_factoryId_companyId_fkey" FOREIGN KEY ("factoryId", "companyId") REFERENCES "Factory"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceProcess" ADD CONSTRAINT "PieceProcess_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "Piece"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PieceProcess" ADD CONSTRAINT "PieceProcess_processTypeId_fkey" FOREIGN KEY ("processTypeId") REFERENCES "ProcessType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessType" ADD CONSTRAINT "ProcessType_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Piece" ADD CONSTRAINT "Piece_partId_fkey" FOREIGN KEY ("partId") REFERENCES "OrderPart"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Piece" ADD CONSTRAINT "Piece_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Project" ADD CONSTRAINT "Project_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Material"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Sheet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Package" ADD CONSTRAINT "Package_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Package" ADD CONSTRAINT "Package_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Package" ADD CONSTRAINT "Package_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyCodeCounter" ADD CONSTRAINT "CompanyCodeCounter_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageItem" ADD CONSTRAINT "PackageItem_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageItem" ADD CONSTRAINT "PackageItem_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "Piece"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageHardware" ADD CONSTRAINT "PackageHardware_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "Package"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageHardware" ADD CONSTRAINT "PackageHardware_hardwareId_fkey" FOREIGN KEY ("hardwareId") REFERENCES "Hardware"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_factoryId_fkey" FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hardware" ADD CONSTRAINT "Hardware_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Machine" ADD CONSTRAINT "Machine_factoryId_fkey" FOREIGN KEY ("factoryId") REFERENCES "Factory"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
