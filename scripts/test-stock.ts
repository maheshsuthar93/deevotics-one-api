// Use only an isolated migrated database. Fixtures are retained for inspection.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { prisma as db } from "../src/config/prisma.js";
import { runOptimizationMaterialGroup } from "../src/modules/optimization-material-group/optimization-material-group.service.js";
import * as sheets from "../src/modules/sheet/sheet.service.js";
import * as layouts from "../src/modules/optimization-layout/optimization-layout.service.js";
import * as packages from "../src/modules/package/package.service.js";
import { createInventoryTransaction as move } from "../src/modules/inventory-transaction/inventory-transaction.service.js";
import { getInventoryAnalytics, getInventoryBalances } from "../src/modules/inventory-balance/inventory-balance.service.js";
import {
  createHardware,
  updateHardware,
} from "../src/modules/hardware/hardware.service.js";
import { updateMaterial } from "../src/modules/material/material.service.js";
import { classifyRemainingArea } from "../src/modules/optimization/optimization.service.js";

async function run() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "localhost");
  assert.equal(url.searchParams.get("host"), "/tmp/deev-stock-pg");
  assert.equal(url.port, "57643");
  const { id: companyId } = await db.company.create({
    data: { name: randomUUID() },
  });
  const { id: factoryId } = await db.factory.create({
    data: { companyId, name: "Stock" },
  });
  const wh = async (name: string) =>
    (await db.warehouse.create({ data: { companyId, factoryId, name } })).id;
  const warehouseId = await wh("Source"),
    destinationWarehouseId = await wh("Destination");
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
  await assert.rejects(
    db.orderPart.create({ data: { ...part, thickness: 12 } }),
  );
  const panel = await db.orderPart.create({
    data: { ...part, grain: true, grainDirection: "WIDTH" },
  });
  const receipt = {
    materialId,
    warehouseId,
    width: 1200,
    height: 2400,
    quantity: 2,
    referenceId: randomUUID(),
  };
  const {
    sheets: [a, b],
  } = await sheets.createFullSheets(receipt, companyId);
  assert.equal(a.grainDirection, "LENGTH");
  await assert.rejects(sheets.createFullSheets(receipt, companyId));
  assert.equal(await db.sheet.count({ where: { materialId } }), 2);
  await assert.rejects(
    updateMaterial(materialId, companyId, { thickness: 16 }),
  );
  const {
    sheets: [c],
  } = await sheets.createFullSheets(
    { ...receipt, width: 900, referenceId: randomUUID(), quantity: 1 },
    companyId,
  );
  const raced = await Promise.allSettled(
    [1, 2].map(() => sheets.reserveSheet(c.id, companyId)),
  );
  assert.equal(raced.filter((x) => x.status === "fulfilled").length, 1);
  const transfer = {
    warehouseId: destinationWarehouseId,
    sourceWarehouseId: warehouseId,
  };
  await assert.rejects(sheets.transferSheet(c.id, companyId, transfer));
  await sheets.releaseSheet(c.id, companyId);
  assert.equal(
    (await sheets.transferSheet(c.id, companyId, transfer)).sheet.sheetCode,
    c.sheetCode,
  );
  const { id: optimizationId } = await db.optimization.create({
    data: { orderId, companyId, optimizationNo: "1" },
  });
  let { id: materialGroupId } = await db.optimizationMaterialGroup.create({
    data: { materialId, optimizationId },
  });
  const layout = (width: number, height: number, n = 1) =>
    db.optimizationLayout.create({
      data: {
        materialGroupId,
        sheets: {
          create: Array.from({ length: n }, (_, i) => ({
            sheetNo: i + 1,
            width,
            height,
            grainDirection: "LENGTH" as const,
          })),
        },
      },
      include: { sheets: true },
    });
  const piece = await db.piece.create({
    data: {
      companyId,
      pieceNumber: 1,
      pieceCode: "1",
      partId: panel.id,
      width: 200,
      height: 200,
      thickness: 18,
    },
  });
  await db.optimizationPiece.create({
    data: { materialGroupId, pieceId: piece.id },
  });
  await runOptimizationMaterialGroup(materialGroupId);
  const generated = await db.optimizationLayout.findFirstOrThrow({
    where: { materialGroupId },
    include: { sheets: { include: { layoutItems: true } } },
  });
  assert.equal(generated.status, "GENERATED");
  assert.equal(generated.sheets[0].sheetId, null);
  assert.equal(generated.sheets[0].layoutItems[0].rotated, true);
  assert.equal(generated.sheets[0].grainDirection, "LENGTH");
  assert.equal(
    await db.sheet.count({ where: { materialId, status: "RESERVED" } }),
    0,
  );
  // Manual pieces must be individually traceable without changing full stock.
  const manual = {
    materialId, warehouseId, width: 500, height: 400, quantity: 2,
    referenceId: randomUUID(),
  };
  const before = await getInventoryAnalytics(companyId);
  const { sheets: pieces } = await sheets.registerOffcuts(manual, companyId);
  await assert.rejects(sheets.registerOffcuts(manual, companyId), /already recorded/);
  await assert.rejects(sheets.registerOffcuts(manual, randomUUID()));
  const listed = await sheets.getSheets(companyId, 1, 10, undefined, warehouseId, "OFFCUT");
  assert.equal(listed.data.length, 2);
  assert.ok(listed.data.every(s => s.parentId === null && s.status === "AVAILABLE"));
  const events = await db.inventoryTransaction.findMany({
    where: { referenceId: manual.referenceId },
  });
  assert.equal(events.length, 2);
  assert.deepEqual(new Set(events.map(e => e.sheetId)), new Set(pieces.map(s => s.id)));
  assert.ok(events.every(e => e.transactionType === "OFFCUT_IN" && e.quantityChange.isZero()));
  const checkStock = async (availablePieces: number, held = 0) => {
    const summary = await getInventoryAnalytics(companyId);
    assert.equal(summary.offcutCount, availablePieces);
    assert.equal(summary.reservedOffcutCount, held);
    assert.equal(Number(summary.offcutAreaSqm), availablePieces * 0.2);
    assert.equal(String(summary.onHand), String(before.onHand));
    assert.equal(String(summary.reserved), String(before.reserved));
    const lines = (await getInventoryBalances(1, 100, companyId)).data;
    const source = lines.find(b => b.warehouseId === warehouseId)!;
    assert.equal(source.offcutCount, availablePieces);
    assert.equal(source.reservedOffcutCount, held);
    assert.equal(source.fullSheetCount, 2);
    assert.equal(Number(source.available), 2);
    assert.equal(lines.find(b => b.warehouseId === destinationWarehouseId)!.offcutCount, 0);
  };
  await checkStock(2);
  const originalGroup = materialGroupId;
  const manualOptimization = await db.optimization.create({
    data: { orderId, companyId, optimizationNo: "manual" },
  });
  materialGroupId = (await db.optimizationMaterialGroup.create({
    data: { materialId, optimizationId: manualOptimization.id },
  })).id;
  // An otherwise matching offcut in another factory cannot cover a shortage.
  const otherFactory = await db.factory.create({
    data: { companyId, name: "Remote stock" },
  });
  const remote = await db.warehouse.create({
    data: { companyId, factoryId: otherFactory.id, name: "Remote" },
  });
  const remoteInput = {
    ...manual,
    warehouseId: remote.id,
    quantity: 1,
    referenceId: randomUUID(),
  };
  const remoteReceipt = await sheets.registerOffcuts(remoteInput, companyId);
  assert.equal(Number(remoteReceipt.inventory.onHand), 0);
  const shortage = await layout(manual.width, manual.height, 3);
  await assert.rejects(layouts.selectOptimizationLayout(shortage.id), /no longer available/);
  await sheets.scrapSheet(remoteReceipt.sheets[0].id, companyId);
  await db.factory.update({ where: { id: otherFactory.id }, data: { isActive: false } });
  await assert.rejects(sheets.registerOffcuts({
    ...remoteInput, referenceId: randomUUID(),
  }, companyId), /inactive/);
  assert.equal(await db.sheet.count({ where: { warehouseId: remote.id } }), 1);
  await checkStock(2);
  const plan = await layout(manual.width, manual.height, 2);
  await layouts.selectOptimizationLayout(plan.id);
  await checkStock(0, 2);
  await assert.rejects(sheets.releaseSheet(pieces[0].id, companyId));
  await layouts.cancelOptimizationLayout(plan.id);
  await checkStock(2);
  const cut = await layout(manual.width, manual.height, 2);
  await layouts.selectOptimizationLayout(cut.id);
  await layouts.startOptimizationProduction(cut.id);
  await checkStock(0, 2);
  await layouts.completeOptimizationProduction(cut.id);
  await checkStock(0);
  for (const piece of pieces) {
    const used = await db.sheet.findUniqueOrThrow({ where: { id: piece.id } });
    assert.equal(used.status, "USED");
    const history = await db.inventoryTransaction.findMany({
      where: { sheetId: piece.id }, orderBy: { createdAt: "asc" },
    });
    assert.deepEqual(history.map(e => e.transactionType),
      ["OFFCUT_IN", "RESERVE", "RELEASE", "RESERVE", "PRODUCTION_OUT"]);
    assert.ok(history.every(e => e.quantityChange.isZero()));
  }
  materialGroupId = originalGroup;
  const tooMany = await layout(1200, 2400, 3);
  await assert.rejects(layouts.selectOptimizationLayout(tooMany.id));
  assert.equal(
    await db.sheet.count({ where: { materialId, status: "RESERVED" } }),
    0,
  );
  const one = await layout(1200, 2400);
  await layouts.selectOptimizationLayout(one.id);
  const link = await db.optimizationSheet.findUniqueOrThrow({
    where: { id: one.sheets[0].id },
  });
  assert.ok(link.sheetId);
  await assert.rejects(sheets.releaseSheet(link.sheetId, companyId));
  await layouts.cancelOptimizationLayout(one.id);
  assert.equal(
    (await db.optimizationSheet.findUniqueOrThrow({ where: { id: link.id } }))
      .sheetId,
    link.sheetId,
  );
  const two = await layout(1200, 2400, 2);
  await layouts.selectOptimizationLayout(two.id);
  await layouts.startOptimizationProduction(two.id);
  const area = await db.optimizationRemainingArea.create({
    data: {
      optimizationSheetId: two.sheets[0].id,
      x: 0,
      y: 0,
      width: 300,
      height: 300,
    },
  });
  const overlap = await db.optimizationRemainingArea.create({
    data: {
      optimizationSheetId: two.sheets[0].id,
      x: 100,
      y: 100,
      width: 300,
      height: 300,
    },
  });
  await assert.rejects(
    classifyRemainingArea(overlap.id, "OFFCUT", companyId),
    /overlapping/,
  );
  await db.optimizationRemainingArea.update({
    where: { id: overlap.id },
    data: { x: 400 },
  });
  await classifyRemainingArea(overlap.id, "SCRAP", companyId);
  await classifyRemainingArea(area.id, "OFFCUT", companyId);
  await assert.rejects(classifyRemainingArea(area.id, "OFFCUT", companyId));
  await layouts.completeOptimizationProduction(two.id);
  const balance = () =>
    db.inventoryBalance.findFirstOrThrow({
      where: { warehouseId, materialId },
    });
  assert.equal((await balance()).onHand.toString(), "0");
  const snapshot = (await getInventoryBalances(1, 100, companyId)).data.find(
    (b) => b.materialId === materialId && b.warehouseId === warehouseId,
  )!;
  assert.equal(snapshot.offcutCount, 1);
  assert.equal(snapshot.offcutAreaSqm.toString(), "0.09");
  const next = await db.optimization.create({
    data: { orderId, companyId, optimizationNo: "2" },
  });
  materialGroupId = (
    await db.optimizationMaterialGroup.create({
      data: { materialId, optimizationId: next.id },
    })
  ).id;
  const offcut = await layout(300, 300);
  await layouts.selectOptimizationLayout(offcut.id);
  assert.equal((await balance()).reserved.toString(), "0");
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
  const request = { orderId, hardwareItems: [item], referenceId: randomUUID() };
  const pack = await packages.createPackage(request, companyId);
  await assert.rejects(packages.createPackage(request, companyId));
  await assert.rejects(updateHardware(hardwareId, companyId, { unit: "PCS" }));
  await assert.rejects(
    createHardware({
      companyId,
      warehouseId,
      code: "PCS",
      name: "Hinge",
      unit: "PCS",
      type: "HINGE",
      quantity: 0.5,
    }),
  );
  assert.deepEqual(await stock(), ["5.125", "1.125"]);
  await packages.updatePackageHardware(pack.id, hardwareId, 2.5, warehouseId);
  assert.deepEqual(await stock(), ["5.125", "2.5"]);
  await assert.rejects(
    packages.updatePackageHardware(pack.id, hardwareId, 6, warehouseId),
  );
  await packages.removePackageHardware(pack.id, hardwareId, warehouseId);
  assert.deepEqual(await stock(), ["5.125", "0"]);
  await packages.addPackageHardware(pack.id, hardwareId, 1.125, warehouseId);
  await packages.packPackage(pack.id);
  await assert.rejects(packages.packPackage(pack.id));
  await packages.loadPackage(pack.id, warehouseId);
  assert.deepEqual(await stock(), ["4", "0"]);
  const input = {
    warehouseId,
    hardwareId,
    quantityChange: 1.25,
    transactionType: "TRANSFER_OUT" as const,
    destinationWarehouseId,
    referenceId: randomUUID(),
  };
  await move(input, companyId);
  await assert.rejects(move(input, companyId));
  await assert.rejects(move(input, randomUUID()));
  assert.deepEqual(await stock(), ["2.75", "0"]);
  await assert.rejects(db.inventoryBalance.create({ data: { warehouseId } }));
  await assert.rejects(
    db.inventoryBalance.updateMany({
      where: { warehouseId, hardwareId },
      data: { reserved: 20 },
    }),
  );
  const sqm = await db.material.create({
    data: {
      companyId,
      code: "2",
      name: "Area",
      type: "MDF",
      unit: "SQM",
      thickness: 12,
    },
  });
  const received = await sheets.createFullSheets(
    { materialId: sqm.id, warehouseId, width: 1250, height: 2000, quantity: 3 },
    companyId,
  );
  assert.equal(received.inventory.onHand.toString(), "7.5");
  await sheets.scrapSheet(received.sheets[0].id, companyId);
  await assert.rejects(sheets.reserveSheet(received.sheets[0].id, companyId));
  const areaInput = { ...manual, materialId: sqm.id, referenceId: randomUUID() };
  const areaReceipt = await sheets.registerOffcuts(areaInput, companyId);
  assert.equal(Number(areaReceipt.inventory.onHand), 5.4);
  const areaPiece = areaReceipt.sheets[0].id;
  const areaBalance = () => db.inventoryBalance.findFirstOrThrow({
    where: { warehouseId, materialId: sqm.id },
  });
  await sheets.reserveSheet(areaPiece, companyId);
  assert.equal(Number((await areaBalance()).reserved), 0.2);
  await sheets.releaseSheet(areaPiece, companyId);
  assert.equal(Number((await areaBalance()).reserved), 0);
  await sheets.reserveSheet(areaPiece, companyId);
  await sheets.startProduction(areaPiece, companyId);
  await sheets.consumeSheet(areaPiece, companyId);
  assert.equal(Number((await areaBalance()).onHand), 5.2);
  assert.equal(Number((await areaBalance()).reserved), 0);
  const competing = await Promise.allSettled(
    [1, 2].map(() =>
      move(
        {
          hardwareId,
          warehouseId,
          transactionType: "RESERVE",
          quantityChange: 2,
          referenceId: randomUUID(),
        },
        companyId,
      ),
    ),
  );
  assert.equal(competing.filter((r) => r.status === "fulfilled").length, 1);
  assert.deepEqual(await stock(), ["2.75", "2"]);
  const history = await db.inventoryTransaction.findFirstOrThrow({
    where: { hardwareId },
  });
  await assert.rejects(
    db.inventoryTransaction.delete({ where: { id: history.id } }),
  );
  const other = await db.company.create({ data: { name: randomUUID() } });
  const otherMaterial = await db.material.create({
    data: {
      companyId: other.id,
      code: "1",
      unit: "KG",
      name: "Other",
      type: "OTHER",
    },
  });
  await assert.rejects(
    db.inventoryBalance.create({
      data: { warehouseId, materialId: otherMaterial.id },
    }),
  );
  const wrong = await db.warehouse.create({
    data: {
      name: "Other plant",
      companyId,
      factoryId: (
        await db.factory.create({ data: { name: "Other", companyId } })
      ).id,
    },
  });
  await assert.rejects(
    packages.createPackage(
      { orderId, hardwareItems: [{ ...item, warehouseId: wrong.id }] },
      companyId,
    ),
  );
  await assert.rejects(
    move(
      {
        ...input,
        destinationWarehouseId: randomUUID(),
        quantityChange: 0.5,
        referenceId: randomUUID(),
      },
      companyId,
    ),
  );
  assert.deepEqual(await stock(), ["2.75", "2"]);
  console.log("Stock workflow assertions passed");
}
run()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
