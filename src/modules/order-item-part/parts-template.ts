import ExcelJS from "exceljs";
import { prisma } from "../../config/prisma.js";

export const materialFields = {
  id: true, code: true, name: true, thickness: true, brand: true, color: true,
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
    ["Add one part per row on the Parts Template sheet."],
    ["Enter name, width, height, thickness and quantity. Thickness must match the material in mm."],
    ["Select the material from the materialName dropdown. You no longer need to enter materialCode manually."],
    ["You can copy and paste the same selection across rows. Older files can use materialCode or materialName."],
    ["Download a fresh template if newly added materials are missing."],
    ["grain and rotatable accept true/false, yes/no, or 1/0."],
    ["When grain is true, grainDirection must be LENGTH or WIDTH."],
    ["Edge band fields are optional and may be zero."],
  ]);
  const parts = book.addWorksheet("Parts Template");
  parts.addRow([
    "partNumber", "name", "width", "height", "thickness", "quantity",
    "materialCode", "materialName", "rotatable", "grain", "grainDirection",
    "edgeBandTop", "edgeBandBottom", "edgeBandLeft", "edgeBandRight",
  ]);
  parts.columns.forEach(column => { column.width = 20; });
  parts.getColumn("G").hidden = true;
  parts.getColumn("H").width = 65;
  parts.autoFilter = "A1:O1";
  const list = book.addWorksheet("Materials", { state: "hidden" });
  list.addRow(["code", "name", "thickness", "brand", "color", "displayLabel"]);
  for (const m of materials) {
    list.addRow([m.code, m.name, m.thickness, m.brand, m.color, materialLabel(m)]);
  }
  if (materials.length) {
    book.definedNames.add(`Materials!$F$2:$F$${list.rowCount}`, "MaterialLabels");
    // ExcelJS exposes range validation at runtime only. Avoid creating a million cells.
    const { dataValidations } = parts as ExcelJS.Worksheet & {
      dataValidations: { add(range: string, rule: ExcelJS.DataValidation): void };
    };
    dataValidations.add("H2:H1048576", {
      type: "list", allowBlank: true, formulae: ["MaterialLabels"],
      showErrorMessage: true, error: "Select an active material from the list.",
    });
  } else {
    instructions.addRow(["No active materials are available. Activate a material and download a fresh template."]);
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
