BEGIN;
-- Fail closed before any lossy conversion. Never guess an item or warehouse.
LOCK TABLE "InventoryBalance","InventoryTransaction","PackageHardware","Sheet","Package" IN ACCESS EXCLUSIVE MODE;
UPDATE "InventoryBalance" SET "minStock"=0 WHERE "minStock" IS NULL;
DO $$ BEGIN
 IF EXISTS (
 SELECT 1 FROM (
 SELECT "materialId","hardwareId","warehouseId" FROM "InventoryBalance"
 UNION ALL SELECT "materialId","hardwareId","warehouseId" FROM "InventoryTransaction"
 ) i JOIN "Warehouse" w ON w.id=i."warehouseId"
 LEFT JOIN "Material" m ON m.id=i."materialId" LEFT JOIN "Hardware" h ON h.id=i."hardwareId"
 WHERE (m.id IS NULL)=(h.id IS NULL) OR coalesce(m."companyId",h."companyId")<>w."companyId"
 ) THEN RAISE EXCEPTION 'Resolve ambiguous or cross-company inventory rows before migration'; END IF;
 IF EXISTS (SELECT 1 FROM (
 SELECT "onHand" q FROM "InventoryBalance" UNION ALL SELECT reserved FROM "InventoryBalance"
 UNION ALL SELECT "quantityChange" FROM "InventoryTransaction" UNION ALL SELECT quantity FROM "PackageHardware"
 ) v WHERE q::numeric<>round(q::numeric,3) OR abs(q)>=100000000000)
 THEN RAISE EXCEPTION 'Review quantities outside Decimal(14,3) precision'; END IF;
END $$;
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "InventoryTransactionType" ADD VALUE 'OPENING_IN';
ALTER TYPE "InventoryTransactionType" ADD VALUE 'OFFCUT_IN';
ALTER TYPE "InventoryTransactionType" ADD VALUE 'SCRAP_OUT';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "HardwareType" ADD VALUE 'DRAWER_SYSTEM';
ALTER TYPE "HardwareType" ADD VALUE 'SLIDING_SYSTEM';
ALTER TYPE "HardwareType" ADD VALUE 'LEG';
ALTER TYPE "HardwareType" ADD VALUE 'BRACKET';
ALTER TYPE "HardwareType" ADD VALUE 'EDGE_BAND';
ALTER TYPE "HardwareType" ADD VALUE 'ADHESIVE';
ALTER TYPE "HardwareType" ADD VALUE 'FASTENER';
ALTER TYPE "HardwareType" ADD VALUE 'ACCESSORY';

-- DropForeignKey
ALTER TABLE "Optimization" DROP CONSTRAINT "Optimization_orderId_fkey";

-- DropForeignKey
ALTER TABLE "Sheet" DROP CONSTRAINT "Sheet_materialId_fkey";

-- DropForeignKey
ALTER TABLE "Sheet" DROP CONSTRAINT "Sheet_parentId_fkey";

-- DropForeignKey
ALTER TABLE "Sheet" DROP CONSTRAINT "Sheet_warehouseId_fkey";

-- DropForeignKey
ALTER TABLE "Package" DROP CONSTRAINT "Package_orderId_fkey";

-- DropForeignKey
ALTER TABLE "Warehouse" DROP CONSTRAINT "Warehouse_factoryId_fkey";

-- DropIndex
DROP INDEX "OptimizationSheet_sheetId_key";

-- DropIndex
DROP INDEX "PackageHardware_packageId_hardwareId_key";

-- AlterTable
ALTER TABLE "InventoryBalance" ALTER COLUMN "onHand" SET DATA TYPE DECIMAL(14,3),
ALTER COLUMN "reserved" SET DATA TYPE DECIMAL(14,3),
ALTER COLUMN "minStock" SET NOT NULL,
ALTER COLUMN "minStock" SET DEFAULT 0,
ALTER COLUMN "minStock" SET DATA TYPE DECIMAL(14,3);

-- AlterTable
ALTER TABLE "InventoryTransaction" ADD COLUMN     "requestKey" TEXT,
ADD COLUMN     "sheetId" TEXT,
ALTER COLUMN "quantityChange" SET DATA TYPE DECIMAL(14,3);

-- AlterTable
ALTER TABLE "OptimizationSheet" ADD COLUMN     "grainDirection" "GrainDirection" NOT NULL DEFAULT 'NONE';

-- AlterTable
ALTER TABLE "Material" ADD COLUMN     "brand" TEXT,
ADD COLUMN     "color" TEXT,
ADD COLUMN     "defaultHeight" DOUBLE PRECISION,
ADD COLUMN     "defaultWidth" DOUBLE PRECISION,
ADD COLUMN     "designCode" TEXT,
ADD COLUMN     "finish" TEXT,
ADD COLUMN     "grainDirection" "GrainDirection" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "specification" TEXT;

-- AlterTable
ALTER TABLE "PackageHardware" ADD COLUMN     "warehouseId" TEXT,
ALTER COLUMN "quantity" SET DATA TYPE DECIMAL(14,3);

-- AlterTable
ALTER TABLE "Hardware" ADD COLUMN     "modelNumber" TEXT,
ADD COLUMN     "size" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "InventoryTransaction_requestKey_key" ON "InventoryTransaction"("requestKey");

-- CreateIndex
CREATE INDEX "InventoryTransaction_sheetId_idx" ON "InventoryTransaction"("sheetId");

-- CreateIndex
CREATE INDEX "InventoryTransaction_warehouseId_createdAt_idx" ON "InventoryTransaction"("warehouseId", "createdAt");

-- CreateIndex
CREATE INDEX "OptimizationSheet_sheetId_idx" ON "OptimizationSheet"("sheetId");

-- CreateIndex
CREATE UNIQUE INDEX "OptimizationSheet_layoutId_sheetId_key" ON "OptimizationSheet"("layoutId", "sheetId");

-- CreateIndex
CREATE UNIQUE INDEX "Material_id_companyId_key" ON "Material"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Order_id_companyId_key" ON "Order"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Sheet_id_companyId_materialId_key" ON "Sheet"("id", "companyId", "materialId");

-- CreateIndex
CREATE INDEX "PackageHardware_warehouseId_idx" ON "PackageHardware"("warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "PackageHardware_packageId_hardwareId_warehouseId_key" ON "PackageHardware"("packageId", "hardwareId", "warehouseId");

-- CreateIndex
CREATE UNIQUE INDEX "Warehouse_id_companyId_key" ON "Warehouse"("id", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Hardware_id_companyId_key" ON "Hardware"("id", "companyId");

-- AddForeignKey
ALTER TABLE "InventoryTransaction" ADD CONSTRAINT "InventoryTransaction_sheetId_fkey" FOREIGN KEY ("sheetId") REFERENCES "Sheet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Optimization" ADD CONSTRAINT "Optimization_orderId_companyId_fkey" FOREIGN KEY ("orderId", "companyId") REFERENCES "Order"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_materialId_companyId_fkey" FOREIGN KEY ("materialId", "companyId") REFERENCES "Material"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_parentId_companyId_materialId_fkey" FOREIGN KEY ("parentId", "companyId", "materialId") REFERENCES "Sheet"("id", "companyId", "materialId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_warehouseId_companyId_fkey" FOREIGN KEY ("warehouseId", "companyId") REFERENCES "Warehouse"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Package" ADD CONSTRAINT "Package_orderId_companyId_fkey" FOREIGN KEY ("orderId", "companyId") REFERENCES "Order"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PackageHardware" ADD CONSTRAINT "PackageHardware_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warehouse" ADD CONSTRAINT "Warehouse_factoryId_companyId_fkey" FOREIGN KEY ("factoryId", "companyId") REFERENCES "Factory"("id", "companyId") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Historical loads have an explicit movement. Unloaded lines require one eligible stock location.
WITH candidates AS (
 SELECT l.id,min(w.id) wid FROM "PackageHardware" l JOIN "Package" p ON p.id=l."packageId"
 JOIN "Order" o ON o.id=p."orderId" JOIN "Hardware" h ON h.id=l."hardwareId" AND h."companyId"=p."companyId"
 JOIN "Warehouse" w ON w."companyId"=p."companyId" AND w."factoryId"=o."factoryId"
 WHERE CASE WHEN p.status='LOADED' THEN EXISTS (
 SELECT 1 FROM "InventoryTransaction" t WHERE t."referenceId"=p.id AND t."hardwareId"=h.id AND t."warehouseId"=w.id AND t."transactionType"='PACKAGE_OUT')
 ELSE w.status='ACTIVE' AND EXISTS (SELECT 1 FROM "InventoryBalance" b WHERE b."hardwareId"=h.id AND b."warehouseId"=w.id) END
 GROUP BY l.id HAVING count(*)=1
)
UPDATE "PackageHardware" l SET "warehouseId"=c.wid FROM candidates c WHERE c.id=l.id;
DO $$ BEGIN
 IF EXISTS (SELECT FROM "PackageHardware" WHERE "warehouseId" IS NULL)
 THEN RAISE EXCEPTION 'Missing or ambiguous warehouse for existing package hardware. Verify allocations before migration'; END IF;
END $$;
ALTER TABLE "PackageHardware" ALTER COLUMN "warehouseId" SET NOT NULL, ADD CHECK (quantity>0);
ALTER TABLE "InventoryBalance" ADD CHECK (("materialId" IS NOT NULL) <> ("hardwareId" IS NOT NULL));
ALTER TABLE "InventoryTransaction" ADD CHECK (("materialId" IS NOT NULL) <> ("hardwareId" IS NOT NULL)),
 ADD CHECK ("sheetId" IS NULL OR "materialId" IS NOT NULL);
ALTER TABLE "Material" ADD CHECK (thickness>0 AND "defaultWidth">0 AND "defaultHeight">0);
ALTER TABLE "Sheet" ADD CHECK (width>0 AND height>0);
UPDATE "OptimizationSheet" os SET "grainDirection"=s."grainDirection" FROM "Sheet" s WHERE s.id=os."sheetId";
-- Rebuild physical aggregates, including zero rows for warehouses with depleted stock.
UPDATE "InventoryBalance" b SET "onHand"=0,reserved=0 FROM "Material" m
 WHERE b."materialId"=m.id AND m.unit IN ('SHEET','SQM','SQFT');
WITH stock AS (
 SELECT s.*, CASE m.unit WHEN 'SHEET' THEN CASE WHEN s.type='FULL' THEN 1 ELSE 0 END
 ELSE s.width::numeric*s.height::numeric / CASE WHEN m.unit='SQM' THEN 1000000 ELSE 92903.04 END END qty
 FROM "Sheet" s JOIN "Material" m ON m.id=s."materialId" WHERE m.unit IN ('SHEET','SQM','SQFT')
)
INSERT INTO "InventoryBalance"(id,"materialId","warehouseId","onHand",reserved)
 SELECT gen_random_uuid()::text,"materialId","warehouseId",
 coalesce(sum(qty) FILTER (WHERE status IN ('AVAILABLE','RESERVED','IN_PRODUCTION')),0),
 coalesce(sum(qty) FILTER (WHERE status IN ('RESERVED','IN_PRODUCTION')),0)
 FROM stock GROUP BY "materialId","warehouseId"
 ON CONFLICT ("materialId","warehouseId") DO UPDATE SET "onHand"=excluded."onHand",reserved=excluded.reserved;
-- Old workflow deducted on loading only. Reserve outstanding packing lines and settle packed ones.
WITH changes AS (
 SELECT l."hardwareId",l."warehouseId",sum(CASE WHEN p.status='PACKING' THEN quantity ELSE 0 END) hold,
 sum(CASE WHEN p.status='PACKED' THEN quantity ELSE 0 END) used
 FROM "PackageHardware" l JOIN "Package" p ON p.id=l."packageId" GROUP BY 1,2
)
UPDATE "InventoryBalance" b SET reserved=b.reserved+c.hold,"onHand"=b."onHand"-c.used
 FROM changes c WHERE b."hardwareId"=c."hardwareId" AND b."warehouseId"=c."warehouseId";
INSERT INTO "InventoryTransaction"(id,"hardwareId","warehouseId","quantityChange","transactionType","referenceType","referenceId",notes)
 SELECT gen_random_uuid()::text,l."hardwareId",l."warehouseId",CASE WHEN p.status='PACKING' THEN quantity ELSE -quantity END,
 (CASE WHEN p.status='PACKING' THEN 'RESERVE' ELSE 'PACKAGE_OUT' END)::"InventoryTransactionType",'PACKAGE',p.id,'Packing workflow migration'
 FROM "PackageHardware" l JOIN "Package" p ON p.id=l."packageId" WHERE p.status<>'LOADED';
ALTER TABLE "InventoryBalance" ADD CHECK ("onHand">=0 AND reserved>=0 AND reserved<="onHand" AND "minStock">=0);
CREATE FUNCTION immutable_stock_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Inventory history is immutable. Post an adjustment.'; END $$;
CREATE TRIGGER immutable_stock_history BEFORE UPDATE OR DELETE ON "InventoryTransaction" FOR EACH ROW EXECUTE FUNCTION immutable_stock_history();
-- Reject inconsistent legacy references before enabling the new workflows.
DO $$ BEGIN
 IF EXISTS (SELECT FROM "OrderPart" p JOIN "OrderItem" i ON i.id=p."orderItemId"
 JOIN "Order" o ON o.id=i."orderId" JOIN "Material" m ON m.id=p."materialId"
 WHERE o."companyId"<>m."companyId" OR (NOT p."isDeleted" AND p.thickness IS DISTINCT FROM m.thickness))
 OR EXISTS (SELECT FROM "Sheet" s JOIN "Material" m ON s."materialId"=m.id WHERE m.thickness IS NULL OR m.unit='KG')
 THEN RAISE EXCEPTION 'Verify sheet materials, scope and part thickness in mm'; END IF;
 IF EXISTS (SELECT FROM "OptimizationMaterialGroup" g JOIN "Material" m ON g."materialId"=m.id
 JOIN "Optimization" o ON g."optimizationId"=o.id WHERE m."companyId"<>o."companyId")
 OR EXISTS (SELECT FROM "OptimizationSheet" os JOIN "Sheet" s ON os."sheetId"=s.id
 JOIN "OptimizationLayout" l ON os."layoutId"=l.id JOIN "OptimizationMaterialGroup" g ON l."materialGroupId"=g.id
 WHERE g."materialId"<>s."materialId")
 THEN RAISE EXCEPTION 'Verify optimization material and physical sheet links'; END IF;
 IF EXISTS (SELECT FROM "Hardware" h JOIN "InventoryBalance" b ON b."hardwareId"=h.id WHERE h.unit NOT IN ('KG','METER')
 AND (b."onHand"<>trunc(b."onHand") OR b.reserved<>trunc(b.reserved) OR b."minStock"<>trunc(b."minStock")))
 OR EXISTS (SELECT FROM "Hardware" h JOIN "PackageHardware" l ON l."hardwareId"=h.id WHERE h.unit NOT IN ('KG','METER') AND l.quantity<>trunc(l.quantity))
 THEN RAISE EXCEPTION 'Resolve fractional count-based hardware'; END IF;
END $$;

-- A transaction can reference a sheet after it has moved to another warehouse.
-- Check company and material without tying history to the current location.
CREATE FUNCTION validate_stock_scope() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tenant text; item_unit text;
BEGIN
 SELECT "companyId" INTO tenant FROM "Warehouse" WHERE id=NEW."warehouseId";
 IF NEW."hardwareId" IS NOT NULL THEN
   SELECT unit::text INTO item_unit FROM "Hardware" WHERE id=NEW."hardwareId" AND "companyId"=tenant;
   IF item_unit IS NULL THEN RAISE EXCEPTION 'Invalid hardware warehouse'; END IF;
 ELSIF NOT EXISTS (SELECT FROM "Material" WHERE id=NEW."materialId" AND "companyId"=tenant)
 THEN RAISE EXCEPTION 'Invalid material warehouse'; END IF;
 IF TG_TABLE_NAME='InventoryTransaction' THEN
   IF NEW."sheetId" IS NOT NULL AND NOT EXISTS (SELECT FROM "Sheet" WHERE id=NEW."sheetId" AND "companyId"=tenant AND "materialId"=NEW."materialId")
   THEN RAISE EXCEPTION 'Invalid sheet transaction'; END IF;
   IF item_unit NOT IN ('KG','METER') AND NEW."quantityChange"<>trunc(NEW."quantityChange") THEN RAISE EXCEPTION 'Whole units required'; END IF;
 ELSIF TG_TABLE_NAME='PackageHardware' THEN
   IF NOT EXISTS (SELECT FROM "Package" p JOIN "Order" o ON o.id=p."orderId" JOIN "Warehouse" w ON w."factoryId"=o."factoryId"
     WHERE p.id=NEW."packageId" AND p."companyId"=tenant AND w.id=NEW."warehouseId")
   THEN RAISE EXCEPTION 'Invalid package warehouse'; END IF;
   IF item_unit NOT IN ('KG','METER') AND NEW.quantity<>trunc(NEW.quantity) THEN RAISE EXCEPTION 'Whole units required'; END IF;
 ELSIF item_unit NOT IN ('KG','METER') AND (NEW."onHand"<>trunc(NEW."onHand") OR NEW.reserved<>trunc(NEW.reserved) OR NEW."minStock"<>trunc(NEW."minStock"))
 THEN RAISE EXCEPTION 'Whole units required'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER balance_scope BEFORE INSERT OR UPDATE ON "InventoryBalance" FOR EACH ROW EXECUTE FUNCTION validate_stock_scope();
CREATE TRIGGER movement_scope BEFORE INSERT ON "InventoryTransaction" FOR EACH ROW EXECUTE FUNCTION validate_stock_scope();
CREATE TRIGGER package_scope BEFORE INSERT OR UPDATE ON "PackageHardware" FOR EACH ROW EXECUTE FUNCTION validate_stock_scope();

CREATE FUNCTION validate_part_stock() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE selected "Material"%ROWTYPE;
BEGIN
 SELECT * INTO selected FROM "Material" WHERE id=NEW."materialId" FOR SHARE;
 IF selected.thickness IS NULL OR selected.thickness<>NEW.thickness OR NOT EXISTS (
 SELECT FROM "OrderItem" i JOIN "Order" o ON o.id=i."orderId" WHERE i.id=NEW."orderItemId" AND o."companyId"=selected."companyId")
 THEN RAISE EXCEPTION 'Invalid material or thickness for order part'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER part_stock BEFORE INSERT OR UPDATE OF "materialId","orderItemId",thickness ON "OrderPart" FOR EACH ROW EXECUTE FUNCTION validate_part_stock();
COMMIT;
