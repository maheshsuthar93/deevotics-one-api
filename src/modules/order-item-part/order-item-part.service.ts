import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/client.js";
import * as XLSX from "xlsx";
const numericFields = ["width", "height", "thickness", "quantity"] as const;
const edgeFields = [
  "edgeBandTop",
  "edgeBandBottom",
  "edgeBandLeft",
  "edgeBandRight",
] as const;

type ImportIssue = { row: number; field?: string; message: string };
type NormalizedPart = {
  partNumber?: number;
  name: string;
  width: number;
  height: number;
  thickness: number;
  quantity: number;
  materialId: string;
  rotatable: boolean;
  grain: boolean;
  grainDirection?: "NONE" | "LENGTH" | "WIDTH";
  edgeBandTop?: number;
  edgeBandBottom?: number;
  edgeBandLeft?: number;
  edgeBandRight?: number;
};

type ParsedRow = Record<string, unknown>;

const textValue = (value: unknown) => String(value ?? "").trim();
export const getOrderItemPartsByItemId = async (
  page: number,
  limit: number,
  itemId: string,
) => {
  const skip = (page - 1) * limit;

  const [parts, total] = await Promise.all([
    prisma.orderPart.findMany({
      skip,
      take: limit,
      where: {
        orderItemId: itemId,
        isDeleted: false,
      },
      include: {
        material: true,
      },
      orderBy: {
        partNumber: "asc",
      },
    }),

    prisma.orderPart.count({
      where: {
        orderItemId: itemId,
        isDeleted: false,
      },
    }),
  ]);

  return {
    data: parts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
    },
  };
};

export const createOrderItemPart = async (
  data: Prisma.OrderPartUncheckedCreateInput,
) => {
  return prisma.orderPart.create({
    data,
  });
};

export const getOrderItemPartById = async (id: string) => {
  return prisma.orderPart.findUnique({
    where: {
      id,
    },
    include: {
      material: true,
    },
  });
};

export const updateOrderItemPart = async (
  id: string,
  data: Prisma.OrderPartUncheckedUpdateInput,
) => {
  return prisma.orderPart.update({
    where: {
      id,
    },
    data,
  });
};

export const deleteOrderItemPart = async (id: string) => {
  return prisma.orderPart.update({
    where: {
      id,
    },
    data: {
      isDeleted: true,
    },
  });
};
function parseNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const number =
    typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(number) ? number : undefined;
}

function parseBoolean(
  value: unknown,
  defaultValue: boolean,
): boolean | undefined {
  if (value === undefined || value === null || value === "")
    return defaultValue;
  if (typeof value === "boolean") return value;
  const normalized = String(value).trim().toLowerCase();
  if (["true", "yes", "1", "y"].includes(normalized)) return true;
  if (["false", "no", "0", "n"].includes(normalized)) return false;
  return undefined;
}

function parseWorkbook(buffer: Buffer): ParsedRow[] {
  const workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  const sheetName = workbook.SheetNames[1]; //Sheet
  if (!sheetName) throw new Error("The workbook does not contain a worksheet.");
  const rows = XLSX.utils.sheet_to_json<ParsedRow>(workbook.Sheets[sheetName], {
    defval: "",
    raw: true,
  });
  return rows.map((row) => {
    const normalized: ParsedRow = {};
    for (const [key, value] of Object.entries(row))
      normalized[key.trim()] = value;
    return normalized;
  });
}

async function resolveMaterial(row: ParsedRow, companyId: string) {
  const code = textValue(row.materialCode);
  const name = textValue(row.materialName);

  if (code) {
    const material = await prisma.material.findFirst({
      where: {
        companyId,
        code: { equals: code, mode: "insensitive" },
        isActive: true,
      },
      select: { id: true, code: true, name: true, thickness: true },
    });
    if (material) return { material, error: undefined as string | undefined };
  }

  if (name) {
    const matches = await prisma.material.findMany({
      where: {
        companyId,
        name: { equals: name, mode: "insensitive" },
        isActive: true,
      },
      select: { id: true, code: true, name: true, thickness: true },
      take: 2,
    });
    if (matches.length === 1)
      return { material: matches[0], error: undefined as string | undefined };
    if (matches.length > 1)
      return {
        material: undefined,
        error: `Material name '${name}' is ambiguous; provide materialCode.`,
      };
  }

  return {
    material: undefined,
    error:
      code || name
        ? `No active material matched code '${code}' or name '${name}'.`
        : "materialCode or materialName is required.",
  };
}

async function validateOrderItemPartImport(
  orderItemId: string,
  buffer: Buffer,
  companyId: string,
) {
  let rows: ParsedRow[];
  try {
    rows = parseWorkbook(buffer);
  } catch {
    return {
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      validRows: [],
      issues: [
        {
          row: 1,
          message:
            "Unable to read the Excel workbook. Please upload a valid .xlsx or .xls file.",
        },
      ],
    };
  }
  const issues: ImportIssue[] = [];
  const validRows: Array<
    NormalizedPart & {
      sourceRow: number;
      materialCode: string;
      materialName: string;
    }
  > = [];
  const seenPartNumbers = new Set<number>();

  if (rows.length === 0) {
    return {
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      validRows: [],
      issues: [{ row: 1, message: "The worksheet has no data rows." }],
    };
  }

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const sourceRow = index + 2; // Header is row 1.
    const rowIssues: ImportIssue[] = [];
    const name = textValue(row.partName) || textValue(row.name);
    if (!name)
      rowIssues.push({
        row: sourceRow,
        field: "partName",
        message: "Part name is required.",
      });

    const numbers: Record<string, number | undefined> = {};
    for (const field of numericFields) {
      numbers[field] = parseNumber(row[field]);
      if (numbers[field] === undefined) {
        rowIssues.push({
          row: sourceRow,
          field,
          message: `${field} must be a valid number.`,
        });
      } else if (
        field === "quantity"
          ? !Number.isInteger(numbers[field]) || numbers[field]! <= 0
          : numbers[field]! <= 0
      ) {
        rowIssues.push({
          row: sourceRow,
          field,
          message:
            field === "quantity"
              ? "quantity must be a positive integer."
              : `${field} must be greater than zero.`,
        });
      }
    }

    const partNumberRaw = row.partNumber;
    const partNumber =
      partNumberRaw === "" ||
      partNumberRaw === undefined ||
      partNumberRaw === null
        ? undefined
        : parseNumber(partNumberRaw);
    if (
      partNumberRaw !== "" &&
      partNumberRaw !== undefined &&
      partNumberRaw !== null
    ) {
      if (
        partNumber === undefined ||
        !Number.isInteger(partNumber) ||
        partNumber <= 0
      ) {
        rowIssues.push({
          row: sourceRow,
          field: "partNumber",
          message: "partNumber must be a positive integer or blank.",
        });
      } else if (seenPartNumbers.has(partNumber)) {
        rowIssues.push({
          row: sourceRow,
          field: "partNumber",
          message: `Duplicate partNumber ${partNumber} in this workbook.`,
        });
      } else {
        seenPartNumbers.add(partNumber);
      }
    }

    const rotatable = parseBoolean(row.rotatable, true);
    if (rotatable === undefined)
      rowIssues.push({
        row: sourceRow,
        field: "rotatable",
        message: "rotatable must be true/false, yes/no, or 1/0.",
      });
    const grain = parseBoolean(row.grain, false);
    if (grain === undefined)
      rowIssues.push({
        row: sourceRow,
        field: "grain",
        message: "grain must be true/false, yes/no, or 1/0.",
      });

    const grainDirectionRaw = textValue(row.grainDirection).toUpperCase();
    const grainDirection = grainDirectionRaw || undefined;
    if (
      grainDirection &&
      !["NONE", "LENGTH", "WIDTH"].includes(grainDirection)
    ) {
      rowIssues.push({
        row: sourceRow,
        field: "grainDirection",
        message: "grainDirection must be NONE, LENGTH, or WIDTH.",
      });
    }
    const hasDirectionalGrain =
      grainDirection === "LENGTH" || grainDirection === "WIDTH";
    if (grain === true && !hasDirectionalGrain) {
      rowIssues.push({
        row: sourceRow,
        field: "grainDirection",
        message: "grainDirection must be LENGTH or WIDTH when grain is true.",
      });
    } else if (grain === false && hasDirectionalGrain) {
      rowIssues.push({
        row: sourceRow,
        field: "grainDirection",
        message: "grainDirection can only be set when grain is true.",
      });
    }

    const edges: Record<string, number | undefined> = {};
    for (const field of edgeFields) {
      const raw = row[field];
      edges[field] =
        raw === "" || raw === undefined || raw === null
          ? undefined
          : parseNumber(raw);
      if (
        raw !== "" &&
        raw !== undefined &&
        raw !== null &&
        (edges[field] === undefined || edges[field]! < 0)
      ) {
        rowIssues.push({
          row: sourceRow,
          field,
          message: `${field} must be a number greater than or equal to zero, or blank.`,
        });
      }
    }

    const materialResult = await resolveMaterial(row, companyId);
    if (
      materialResult.material &&
      numbers.thickness !== materialResult.material.thickness
    )
      rowIssues.push({
        row: sourceRow,
        field: "thickness",
        message: "Thickness must match material thickness in mm",
      });
    if (!materialResult.material)
      rowIssues.push({
        row: sourceRow,
        field: "materialCode/materialName",
        message: materialResult.error!,
      });

    if (rowIssues.length) {
      issues.push(...rowIssues);
      continue;
    }

    validRows.push({
      sourceRow,
      ...(partNumber === undefined ? {} : { partNumber }),
      name,
      width: numbers.width!,
      height: numbers.height!,
      thickness: numbers.thickness!,
      quantity: numbers.quantity!,
      materialId: materialResult.material!.id,
      materialCode: materialResult.material!.code,
      materialName: materialResult.material!.name,
      rotatable: rotatable!,
      grain: grain!,
      ...(grain && hasDirectionalGrain
        ? { grainDirection: grainDirection as NormalizedPart["grainDirection"] }
        : {}),
      ...edges,
    });
  }

  // Explicit part numbers must not collide with existing parts for this item.
  const explicitNumbers = validRows.flatMap((row) =>
    row.partNumber === undefined ? [] : [row.partNumber],
  );
  if (explicitNumbers.length) {
    const existing = await prisma.orderPart.findMany({
      where: { orderItemId, partNumber: { in: explicitNumbers } },
      select: { partNumber: true },
    });
    const existingSet = new Set(existing.map((part) => part.partNumber));
    for (const row of validRows) {
      if (row.partNumber !== undefined && existingSet.has(row.partNumber)) {
        issues.push({
          row: row.sourceRow,
          field: "partNumber",
          message: `partNumber ${row.partNumber} already exists for this order item.`,
        });
      }
    }
  }

  return {
    totalRows: rows.length,
    validCount: validRows.length,
    errorCount: issues.length,
    validRows,
    issues,
  };
}

export async function importOrderItemParts(
  orderItemId: string,
  buffer: Buffer,
  companyId: string,
) {
  const preview = await validateOrderItemPartImport(
    orderItemId,
    buffer,
    companyId,
  );
  if (preview.issues.length > 0) {
    return { imported: false as const, ...preview };
  }

  const rows = preview.validRows;
  const result = await prisma.$transaction(
    async (tx) => {
      const item = await tx.orderItem.findUnique({
        where: { id: orderItemId },
        select: { id: true, order: { select: { companyId: true } } },
      });
      if (!item || item.order.companyId !== companyId)
        throw new Error("Order item not found.");

      const last = await tx.orderPart.findFirst({
        where: { orderItemId },
        orderBy: { partNumber: "desc" },
        select: { partNumber: true },
      });
      let nextNumber = (last?.partNumber ?? 0) + 1;
      const explicit = new Set(
        rows.flatMap((row) =>
          row.partNumber === undefined ? [] : [row.partNumber],
        ),
      );

      const data: Prisma.OrderPartCreateManyInput[] = rows.map((row) => {
        let partNumber = row.partNumber;
        if (partNumber === undefined) {
          while (explicit.has(nextNumber)) nextNumber += 1;
          partNumber = nextNumber++;
        }
        return {
          orderItemId,
          partNumber,
          name: row.name,
          width: row.width,
          height: row.height,
          thickness: row.thickness,
          quantity: row.quantity,
          materialId: row.materialId,
          rotatable: row.rotatable,
          grain: row.grain,
          grainDirection: row.grainDirection,
          edgeBandTop: row.edgeBandTop,
          edgeBandBottom: row.edgeBandBottom,
          edgeBandLeft: row.edgeBandLeft,
          edgeBandRight: row.edgeBandRight,
        };
      });

      await tx.orderPart.createMany({ data });
      return { count: data.length };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  return {
    imported: true as const,
    importedCount: result.count,
    issues: [] as ImportIssue[],
  };
}
