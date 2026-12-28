import assert from "node:assert/strict";
import test from "node:test";
import * as XLSX from "xlsx";
process.env.DATABASE_URL = "postgresql://localhost/unused";
process.env.JWT_SECRET = "unused-test-secret".repeat(2);
const { prisma } = await import("../src/config/prisma.ts");
const { buildPartsTemplate } = await import("../src/modules/order-item-part/parts-template.ts");
const { importOrderItemParts } = await import("../src/modules/order-item-part/order-item-part.service.ts");

test("company Parts dropdown and legacy import", async () => {
  const base = {
    id: "a", code: "A", name: "MDF", thickness: 18, brand: "GREENPLY",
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
  const label = book.Sheets.Materials.F2.v;
  assert.equal(label, "A | MDF - GREENPLY - WHITE - 18mm");
  assert.match(book.Sheets.Materials.F3.v, /^B .*6mm$/);
  assert.equal(book.Sheets.Materials.A5, undefined);
  const part = (name, code = "", thickness = 18) =>
    ["", "Door", 100, 200, thickness, 2, code, name];
  const run = (rows) => {
    XLSX.utils.sheet_add_aoa(sheet, rows, { origin: "A2" });
    return importOrderItemParts("item", XLSX.write(book, { type: "buffer", bookType: "xlsx" }), "one");
  };
  assert.equal((await run([part(label), part(label), part("oak"), part("", "A")])).imported, true);
  assert.deepEqual(created, ["a", "a", "c", "a"]);
  const invalid = await run([
    part(label, "C"), part("Oak", "A"), part(label, "", 6), part("", "D"),
    part("", "E"), part("Oak", "invalid"), part("MDF"), part("A | Fake"),
  ]);
  assert.deepEqual(invalid.issues.map(i => i.row), [2,3,4,5,6,7,8,9]);
  assert.equal(created.length, 4);
  assert.equal((await read("empty")).Sheets.Materials.A2, undefined);
  for (let i = 0; i < 5000; i++) records.push({ ...base, code: "M" + i });
  assert.equal((await read("one")).Sheets.Materials.A5004.v, "M4999");
});
