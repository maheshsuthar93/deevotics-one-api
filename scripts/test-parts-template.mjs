import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
process.env.DATABASE_URL = "postgresql://localhost/unused";
process.env.JWT_SECRET = "unused-test-secret".repeat(2);
const { prisma } = await import("../src/config/prisma.ts");
const { buildPartsTemplate } = await import("../src/modules/order-item-part/parts-template.ts");
const { importOrderItemParts } = await import("../src/modules/order-item-part/order-item-part.service.ts");

test("Items template imports one sample bookcase", async () => {
  const { importOrderItemsFromExcel } = await import("../src/modules/order-item/order-item.service.ts");
  const buffer = await readFile(new URL("../templates/order-items-template.xlsx", import.meta.url));
  prisma.order.findUnique = async () => ({ id: "order" });
  prisma.$transaction = async fn => fn({
    order: prisma.order,
    orderItem: { findFirst: () => null, create: ({ data }) => data },
  });
  const result = await importOrderItemsFromExcel("order", buffer);
  assert.equal(result.importedCount, 1);
  const [item] = XLSX.utils.sheet_to_json(XLSX.read(buffer).Sheets["Items Template"]);
  assert.deepEqual(item, { name: "SAMPLE - Open bookcase", quantity: 1, allocationStrategy: "AUTO",
    overallWidth: 800, overallHeight: 1200, overallDepth: 300 });
});

test("company Parts dropdown and legacy import", async () => {
  const base = {
    type: "MDF", id: "a", code: "A", name: "MDF", thickness: 18, brand: "GREENPLY",
    color: "WHITE", companyId: "one", isActive: true,
  };
  const records = [
    base, { ...base, id: "b", code: "B", thickness: 6 },
    { ...base, id: "c", code: "C", name: "Oak" },
    { ...base, code: "D", isActive: false },
    { ...base, code: "E", companyId: "two" },
  ];
  prisma.material.findMany = async ({ where }) =>
    records.filter(m => m.companyId === where.companyId && m.isActive === where.isActive);
  const created = [];
  prisma.$transaction = async fn => fn({
    orderItem: { findUnique: () => ({ order: { companyId: "one" } }) },
    orderPart: {
      findFirst: () => null,
      createMany: ({ data }) => created.push(...data.map(row => row.materialId)),
    },
  });

  const read = async (company) =>
    XLSX.read(await buildPartsTemplate(company), { bookFiles: true, cellStyles: true });
  const book = await read("one");
  assert.deepEqual(book.SheetNames, ["Instructions", "Parts Template", "Materials"]);
  assert.equal(book.Workbook.Sheets[2].Hidden, 1);
  assert.equal(book.Workbook.Names.find(n => n.Name === "MaterialLabels").Ref, "Materials!$F$2:$F$4");
  const sheet = book.Sheets["Parts Template"];
  assert.equal(sheet["!cols"][6].hidden, true);
  assert.match(book.files["xl/worksheets/sheet2.xml"].content.toString(),
    /type="list"[^>]*sqref="H2:H1048576"><formula1>MaterialLabels<\/formula1>/);
  for (const workbook of [book, await read("empty")]) {
    const xml = workbook.files["xl/worksheets/sheet2.xml"].content.toString();
    for (const col of ["I", "J"]) {
      assert.ok(xml.includes(`sqref="${col}2:${col}1048576"><formula1>&quot;Yes,No&quot;`));
    }
    assert.ok(xml.includes('sqref="K2:K1048576"><formula1>IF(OR($J2='));
    assert.ok(xml.includes(",GrainDirections,NoGrain)"));
    const options = workbook.Sheets.Materials;
    assert.deepEqual([options.H2.v, options.H3.v, options.I2.v], ["LENGTH", "WIDTH", "NONE"]);
  }
  const label = book.Sheets.Materials.F2.v;
  assert.equal(label, "A | MDF - GREENPLY - WHITE - 18mm");
  assert.match(book.Sheets.Materials.F3.v, /^B .*6mm$/);
  assert.equal(book.Sheets.Materials.A5, undefined);
  const samples = XLSX.utils.sheet_to_json(sheet);
  assert.equal(samples.length, 4);
  assert.equal(samples.reduce((sum, row) => sum + row.quantity, 0), 6);
  assert.equal(samples[1].width + 2 * samples[0].thickness, 800);
  assert.equal((await importOrderItemParts("item", await buildPartsTemplate("one"), "one")).imported, true);
  assert.deepEqual(created, ["a", "a", "a", "a"]);
  created.length = 0;
  assert.equal((await read("empty")).Sheets["Parts Template"].H2, undefined);
  // Clear the sample rows before testing replacement data and legacy files.
  for (const cell of Object.keys(sheet)) {
    if (/^[A-O][2-5]$/.test(cell)) delete sheet[cell];
  }
  const part = (name, code = "", thickness = 18) =>
    ["", "Door", 100, 200, thickness, 2, code, name];
  const run = (rows) => {
    XLSX.utils.sheet_add_aoa(sheet, rows, { origin: "A2" });
    return importOrderItemParts("item", XLSX.write(book, { type: "buffer", bookType: "xlsx" }), "one");
  };
  assert.equal((await run([
    [...part(label), "Yes", "Yes", "LENGTH"],
    [...part(label), "No", "Yes", "WIDTH"],
    [...part("oak"), "Yes", "No", "NONE"],
    part("", "A"),
  ])).imported, true);
  assert.deepEqual(created, ["a", "a", "c", "a"]);
  const invalid = await run([
    part(label, "C"), part("Oak", "A"), part(label, "", 6), part("", "D"),
    part("", "E"), part("Oak", "invalid"), part("MDF"), part("A | Fake"),
    [...part(label), "No", "Yes", "NONE"],
    [...part(label), "Yes", "No", "WIDTH"],
  ]);
  assert.deepEqual(invalid.issues.map(i => i.row), [2,3,4,5,6,7,8,9,10,11]);
  assert.equal(created.length, 4);
  assert.equal((await read("empty")).Sheets.Materials.A2, undefined);
  for (let i = 0; i < 5000; i++) records.push({ ...base, code: "M" + i });
  assert.equal((await read("one")).Sheets.Materials.A5004.v, "M4999");
});
