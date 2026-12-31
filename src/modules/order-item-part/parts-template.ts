import ExcelJS from "exceljs";
import { prisma } from "../../config/prisma.js";

export const materialFields = {
  id: true, code: true, name: true, thickness: true, brand: true, color: true, type: true,
} as const;

export function activeMaterials(companyId: string) {
  if (!companyId) throw new Error("Company is required");
  return prisma.material.findMany({
    where: { companyId, isActive: true },
    select: materialFields,
    orderBy: { code: "asc" },
  });
}

type Material = Awaited<ReturnType<typeof activeMaterials>>[number];

export function materialLabel(m: Material) {
  const details = [
    m.name.trim(),
    m.brand?.replaceAll("_", " "),
    m.color?.replaceAll("_", " "),
    m.thickness == null ? null : `${m.thickness}mm`,
  ].filter(Boolean).join(" - ");
  return `${m.code} | ${details}`;
}

export async function buildPartsTemplate(companyId: string) {
  const materials = await activeMaterials(companyId);
  const book = new ExcelJS.Workbook();
  const instructions = book.addWorksheet("Instructions");
  instructions.getColumn(1).width = 110;
  instructions.addRows([
    ["Rows 2–5 are for the SAMPLE open bookcase (800 × 1200 × 300 mm). Sample rows will be imported if left in place."],
    ["Before entering real parts, clear the contents of A2:O5. Keep the headers and dropdowns."],
    ["Add one part per row on the Parts Template sheet."],
    ["Enter name, width, height, thickness and quantity. Thickness must match the material in mm."],
    ["Select the material from the materialName dropdown. You no longer need to enter materialCode manually."],
    ["You can copy and paste the same selection across rows. Older files can use materialCode or materialName."],
    ["Download a fresh template if newly added materials are missing."],
    ["Choose Yes or No for rotatable and grain. Blank defaults are Yes for rotatable and No for grain."],
    ["Imports also accept true/false or 1/0."],
    ["Set grain first. For Yes, choose LENGTH or WIDTH in grainDirection. For No, choose NONE or leave it blank."],
    ["Edge band fields are optional and may be zero."],
  ]);
  const parts = book.addWorksheet("Parts Template");
  parts.addRow([
    "partNumber", "name", "width", "height", "thickness", "quantity",
    "materialCode", "materialName", "rotatable", "grain", "grainDirection",
    "edgeBandTop", "edgeBandBottom", "edgeBandLeft", "edgeBandRight",
  ]);
  parts.columns.forEach(column => { column.width = 20; });
  instructions.getCell("A1").font = { bold: true };
  parts.getColumn("B").width = 30;
  parts.getColumn("G").hidden = true;
  parts.getColumn("H").width = 65;
  // The top, bottom and shelves fit between the two full-height sides.
  const boards = materials.filter(m =>
    ["MDF", "HDHMR", "PLYWOOD", "PARTICLE_BOARD"].includes(m.type)
    && m.thickness != null && m.thickness > 0 && m.thickness < 300
  );
  const board = boards.find(m => m.thickness === 18) ?? boards[0];
  const thickness = board?.thickness ?? 18;
  const label = board ? materialLabel(board) : null;
  if (!board) {
    instructions.addRow(["No suitable board found. Select a material and check sample dimensions and thickness before import."]);
  }
  const insideWidth = 800 - 2 * thickness;
  parts.addRows([
    [null, "SAMPLE - Side panel", 300, 1200, thickness, 2, null, label, "No", "Yes", "LENGTH", 0, 0, 1, 0],
    [null, "SAMPLE - Top", insideWidth, 300, thickness, 1, null, label, "Yes", "No", "NONE", 1, 0, 0, 0],
    [null, "SAMPLE - Bottom", insideWidth, 300, thickness, 1, null, label, "Yes", "No", "NONE", 1, 0, 0, 0],
    [null, "SAMPLE - Shelf", insideWidth, 300, thickness, 2, null, label, "No", "Yes", "WIDTH", 1, 0, 0, 0],
  ]);
  parts.autoFilter = "A1:O5";
  const list = book.addWorksheet("Materials", { state: "hidden" });
  list.addRow(["code", "name", "thickness", "brand", "color", "displayLabel"]);
  for (const m of materials) {
    list.addRow([m.code, m.name, m.thickness, m.brand, m.color, materialLabel(m)]);
  }
  // Apply one validation per range without creating a million blank cells.
  const { dataValidations } = parts as ExcelJS.Worksheet & {
    dataValidations: { add(range: string, rule: ExcelJS.DataValidation): void };
  };
  function dropdown(column: string, formula: string, error: string) {
    dataValidations.add(`${column}2:${column}1048576`, {
      type: "list", allowBlank: true, formulae: [formula],
      showErrorMessage: true, error,
    });
  }

  dropdown("I", '"Yes,No"', "Choose Yes or No for rotatable.");
  dropdown("J", '"Yes,No"', "Choose Yes or No for grain.");
  list.getCell("H2").value = "LENGTH";
  list.getCell("H3").value = "WIDTH";
  list.getCell("I2").value = "NONE";
  book.definedNames.add("Materials!$H$2:$H$3", "GrainDirections");
  book.definedNames.add("Materials!$I$2", "NoGrain");
  // Keep the row relative so each dropdown follows its own grain cell.
  dropdown("K",
    'IF(OR($J2="Yes",$J2="Y",$J2="TRUE",$J2=TRUE,$J2=1,$J2="1"),GrainDirections,NoGrain)',
    "Choose LENGTH or WIDTH for grain Yes, or NONE for grain No.");

  if (materials.length) {
    book.definedNames.add(`Materials!$F$2:$F$${list.rowCount}`, "MaterialLabels");
    dropdown("H", "MaterialLabels", "Select an active material from the list.");
  } else {
    instructions.addRow(["No active materials are available. Activate a material and download a fresh template."]);
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
