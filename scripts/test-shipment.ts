// Run against a disposable migrated local database.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma as db } from "../src/config/prisma.js";
import * as packages from "../src/modules/package/package.service.js";
import * as shipments from "../src/modules/shipment/shipment.service.js";
import { createHardware } from "../src/modules/hardware/hardware.service.js";

async function run() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "localhost");
  assert.equal(url.pathname, "/shipment_test");
  assert.match(
    url.searchParams.get("host") ?? "",
    /^\/tmp\/ship-pg\.[a-zA-Z0-9]+$/,
  );
  const { id: companyId } = await db.company.create({
    data: { name: randomUUID() },
  });
  const { id: factoryId } = await db.factory.create({
    data: { companyId, name: "Stock" },
  });
  const wh = async (name: string) =>
    (await db.warehouse.create({ data: { companyId, factoryId, name } })).id;
  const warehouseId = await wh("Source");
  const { id: customerId } = await db.customer.create({
    data: { name: "Stock", companyId },
  });
  const { id: orderId } = await db.order.create({
    data: { companyId, customerId, factoryId, orderNumber: 1, orderCode: "1" },
  });
  const { id: materialId } = await db.material.create({
    data: {
      companyId,
      name: "MDF",
      type: "MDF",
      unit: "SHEET",
      code: "1",
      thickness: 18,
      grainDirection: "LENGTH",
    },
  });
  const orderItem = await db.orderItem.create({
    data: { itemNumber: 1, orderId, name: "Frame", quantity: 1 },
  });
  const part = {
    orderItemId: orderItem.id,
    name: "Panel",
    materialId,
    partNumber: 1,
    quantity: 1,
    width: 200,
    height: 200,
    thickness: 18,
  };

  const panel = await db.orderPart.create({ data: part });
  const piece = await db.piece.create({
    data: {
      companyId,
      partId: panel.id,
      pieceNumber: 1,
      pieceCode: "P-1",
      width: 200,
      height: 200,
      thickness: 18,
    },
  });
  const { id: shipmentId } = await shipments.createShipment(
    { orderId },
    companyId,
  );
  const dispatch = () => shipments.dispatchShipment(shipmentId, companyId);
  await assert.rejects(dispatch(), /Complete the order/);
  await db.order.update({
    where: { id: orderId },
    data: { status: "COMPLETED" },
  });
  await assert.rejects(dispatch(), /at least one/);
  await assert.rejects(
    packages.createPackage(
      { orderId, shipmentId, packOnSave: true },
      companyId,
    ),
    /must contain/,
  );
  assert.equal(await db.package.count({ where: { orderId } }), 0);
  const hardware = await createHardware({
    companyId,
    warehouseId,
    code: "1",
    name: "Band",
    unit: "METER",
    type: "EDGE_BAND",
    quantity: 5.125,
  });
  const hardwareId = hardware.id;
  const stock = async () => {
    const x = await db.inventoryBalance.findFirstOrThrow({
      where: { warehouseId, hardwareId },
    });
    return [x.onHand.toString(), x.reserved.toString()];
  };
  const item = { hardwareId, warehouseId, quantity: 1.125 };

  const hardwareBox = await packages.createPackage(
    { orderId, hardwareItems: [item], packOnSave: true },
    companyId,
  );
  assert.equal(hardwareBox.status, "PACKED");
  assert.deepEqual(await stock(), ["4", "0"]);
  await assert.rejects(packages.packPackage(hardwareBox.id));
  await assert.rejects(dispatch(), /Assign all/);
  await shipments.assignPackageToShipment(
    shipmentId,
    hardwareBox.id,
    companyId,
  );
  await assert.rejects(dispatch(), /remaining 1/);
  const draft = await packages.createPackage(
    { orderId, shipmentId, pieceIds: [piece.id] },
    companyId,
  );
  assert.equal(draft.items[0]?.piece.part.orderItem.name, "Frame");
  await packages.updatePackage(draft.id, {
    pieceIds: [],
    hardwareItems: [item],
  });
  assert.deepEqual(await stock(), ["4", "1.125"]);
  await packages.updatePackage(draft.id, {
    pieceIds: [piece.id],
    hardwareItems: [],
    packOnSave: true,
  });
  assert.deepEqual(await stock(), ["4", "0"]);
  await assert.rejects(dispatch(), /Load all/);
  await packages.loadPackage(draft.id, warehouseId);
  await packages.loadPackage(hardwareBox.id, warehouseId);
  assert.equal(
    (await shipments.getShipmentById(shipmentId, companyId))?.dispatchBlocker,
    null,
  );
  await dispatch();
  await assert.rejects(
    packages.createPackage({ orderId }, companyId),
    /pending/,
  );
  await assert.rejects(
    shipments.removePackageFromShipment(shipmentId, draft.id, companyId),
  );
  await assert.rejects(shipments.deliverShipment(shipmentId, companyId));
  await shipments.markShipmentInTransit(shipmentId, companyId);
  await shipments.deliverShipment(shipmentId, companyId);
  assert.equal(
    (await db.order.findUniqueOrThrow({ where: { id: orderId } })).status,
    "DELIVERED",
  );
  console.log("Shipment flow passed");
}
run().finally(() => db.$disconnect());
