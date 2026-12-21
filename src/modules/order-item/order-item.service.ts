import { AllocationStrategy } from "../../generated/browser.js";
import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/client.js";
import * as XLSX from "xlsx";
type CreateOrderItemData = {
  description?: string | null;
  orderId: string;
  name: string;
  quantity: number;
  allocationStrategy?: AllocationStrategy;
  overallWidth?: number;
  overallHeight?: number;
  overallDepth?: number;
};
type UpdateOrderItemData = {
  name?: string;
  quantity?: number;
  allocationStrategy?: AllocationStrategy;
  overallWidth?: number;
  overallHeight?: number;
  overallDepth?: number;
};

export const getOrderItemsByOrderId = async (
  page: number,
  limit: number,
  orderId: string,
  companyId: string,
) => {
  const skip = (page - 1) * limit;

  const [items, total, processTypes] = await Promise.all([
    prisma.orderItem.findMany({
      skip,
      take: limit,
      where: {
        orderId,
      },
      orderBy: {
        createdAt: "desc",
      },
      include: {
        parts: {
          where: {
            isDeleted: false,
          },
          include: {
            pieces: {
              where: {
                isDeleted: false,
              },
              include: {
                pieceProcesses: true,
              },
            },
          },
        },
      },
    }),

    prisma.orderItem.count({
      where: {
        orderId,
      },
    }),
    prisma.processType.findMany({
      where: { companyId },
      select: { id: true },
    }),
  ]);

  const processTypeIds = processTypes.map(({ id }) => id);

  const data = items.map((item) => {
    const pieces = item.parts.flatMap((part) => part.pieces);
    const production = calculateItemProduction(pieces, processTypeIds);

    return {
      ...item,
      production,
    };
  });

  return {
    data,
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

type PieceProgressInput = {
  pieceProcesses: Array<{ processTypeId: string; status: string }>;
};

const calculateItemProduction = (
  pieces: PieceProgressInput[],
  processTypeIds: string[],
) => {
  const totalPieces = pieces.length;
  const completedPieces = pieces.filter((piece) => {
    if (processTypeIds.length === 0) return false;
    const processByType = new Map(
      piece.pieceProcesses.map((process) => [process.processTypeId, process.status]),
    );
    return processTypeIds.every(
      (processTypeId) => processByType.get(processTypeId) === "COMPLETED",
    );
  }).length;

  const hasStarted = pieces.some((piece) =>
    piece.pieceProcesses.some((process) => process.status !== "PENDING"),
  );
  const isComplete =
    totalPieces > 0 &&
    processTypeIds.length > 0 &&
    completedPieces === totalPieces;

  return {
    status: totalPieces === 0 || processTypeIds.length === 0
      ? "PENDING"
      : isComplete
        ? "COMPLETED"
        : hasStarted
          ? "IN_PROGRESS"
          : "PENDING",
    totalPieces,
    completedPieces,
    pendingPieces: totalPieces - completedPieces,
    progressPercent:
      totalPieces === 0
        ? 0
        : Number(((completedPieces / totalPieces) * 100).toFixed(2)),
  };
};

export const createOrderItem = async (data: CreateOrderItemData, transaction?: Prisma.TransactionClient) => {
  const isOrderExists = await (transaction ?? prisma).order.findUnique({
    where: {
      id: data.orderId,
    },
  });

  if (!isOrderExists) {
    throw new Error("Order not found");
  }

  const write = async (tx: Prisma.TransactionClient) => {
    const lastItem = await tx.orderItem.findFirst({
      where: {
        orderId: data.orderId,
      },
      orderBy: {
        itemNumber: "desc",
      },
      select: {
        itemNumber: true,
      },
    });

    const itemNumber = (lastItem?.itemNumber ?? 0) + 1;

    const orderItem = await tx.orderItem.create({
      data: {
        orderId: data.orderId,
        itemNumber,
        name: data.name,
        description: data.description,
        quantity: data.quantity,
        allocationStrategy: data.allocationStrategy,
        overallWidth: data.overallWidth,
        overallHeight: data.overallHeight,
        overallDepth: data.overallDepth,
      },
    });

    return orderItem;
  };
  return transaction ? write(transaction) : prisma.$transaction(write);
};

export const getOrderItemById = async (id: string, companyId: string) => {
  const orderItem = await prisma.orderItem.findFirst({
    where: { id, order: { companyId } },
    include: {
      parts: {
        where: {
          isDeleted: false,
        },
        include: {
          pieces: {
            where: {
              isDeleted: false,
            },
            include: {
              pieceProcesses: true,
            },
          },
        },
      },
    },
  });

  if (!orderItem) {
    return null;
  }

  // ---------------------------------------------------------
  // 1. Collect all pieces belonging to this order item
  // ---------------------------------------------------------

  const pieces = orderItem.parts.flatMap((part) => part.pieces);

  const totalPieces = pieces.length;

  // ---------------------------------------------------------
  // 2. Fetch all available process stages from master
  // ---------------------------------------------------------

  const processTypes = await prisma.processType.findMany({
    where: { companyId },
    orderBy: {
      sequenceOrder: "asc",
    },
    select: {
      id: true,
      name: true,
      sequenceOrder: true,
    },
  });

  // ---------------------------------------------------------
  // 3. Calculate progress for every process stage
  // ---------------------------------------------------------

  const stages = processTypes.map((processType) => {
    let completed = 0;
    let inProgress = 0;

    for (const piece of pieces) {
      const process = piece.pieceProcesses.find(
        (item) => item.processTypeId === processType.id,
      );

      if (process?.status === "COMPLETED") {
        completed++;
      } else if (process?.status === "IN_PROGRESS") {
        inProgress++;
      }
    }

    const pending = totalPieces - completed - inProgress;

    return {
      processTypeId: processType.id,
      name: processType.name,
      sequenceOrder: processType.sequenceOrder,
      total: totalPieces,
      completed,
      inProgress,
      pending,
      progressPercent:
        totalPieces === 0
          ? 0
          : Number(((completed / totalPieces) * 100).toFixed(2)),
    };
  });

  // ---------------------------------------------------------
  // 4. Calculate overall completed piece count
  // ---------------------------------------------------------

  const progress = calculateItemProduction(
    pieces,
    processTypes.map(({ id }) => id),
  );

  // ---------------------------------------------------------
  // 6. Return item details and progress summary
  // ---------------------------------------------------------

  return {
    ...orderItem,

    progress: {
      ...progress,
      stages,
    },
  };
};

export const updateOrderItem = async (
  id: string,
  data: UpdateOrderItemData,
) => {
  const existingItem = await prisma.orderItem.findUnique({
    where: { id },
  });

  if (!existingItem) {
    return null;
  }

  return prisma.orderItem.update({
    where: { id },
    data,
  });
};

export const deleteOrderItem = async (id: string) => {
  return prisma.orderItem.delete({ where: { id } });
};

type ImportIssue = {
  row: number;
  field?: string;
  message: string;
};

type NormalizedOrderItem = {
  name: string;
  quantity: number;
  allocationStrategy: AllocationStrategy;
  overallWidth?: number;
  overallHeight?: number;
  overallDepth?: number;
};

type ParsedRow = Record<string, unknown>;

const requiredHeaders = ["name", "quantity"] as const;
const optionalDimensionHeaders = [
  "overallWidth",
  "overallHeight",
  "overallDepth",
] as const;
const allocationStrategies = Object.values(AllocationStrategy);

const textValue = (value: unknown) => String(value ?? "").trim();

function parseNumber(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "string" && value.trim() === "") return undefined;

  const parsed =
    typeof value === "number" ? value : Number(String(value).trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseWorkbook(buffer: Buffer): {
  rows: Array<{ rowNumber: number; data: ParsedRow }>;
  issues: ImportIssue[];
} {
  let workbook: XLSX.WorkBook;

  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch {
    return {
      rows: [],
      issues: [
        {
          row: 1,
          message: "The uploaded file is not a readable Excel workbook.",
        },
      ],
    };
  }

  const sheetName = "Items Template";
  const worksheet = workbook.Sheets[sheetName];

  if (!worksheet) {
    return {
      rows: [],
      issues: [
        {
          row: 1,
          message: `Required worksheet "${sheetName}" was not found. Please use the Order Items Excel template.`,
        },
      ],
    };
  }

  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, {
    header: 1,
    defval: "",
    raw: true,
    blankrows: true,
  });

  if (matrix.length === 0) {
    return {
      rows: [],
      issues: [{ row: 1, message: 'The "Items Template" worksheet is empty.' }],
    };
  }

  const knownHeaders = [
    "name",
    "quantity",
    "allocationStrategy",
    "overallWidth",
    "overallHeight",
    "overallDepth",
  ];
  const headers = matrix[0].map((value) => {
    const rawHeader = textValue(value);
    return (
      knownHeaders.find(
        (known) => known.toLowerCase() === rawHeader.toLowerCase(),
      ) ?? rawHeader
    );
  });
  const normalizedHeaders = headers.map((value) => value.toLowerCase());
  const headerIssues: ImportIssue[] = [];

  for (const required of requiredHeaders) {
    if (!normalizedHeaders.includes(required.toLowerCase())) {
      headerIssues.push({
        row: 1,
        field: required,
        message: `Required column "${required}" is missing.`,
      });
    }
  }

  if (headerIssues.length > 0) {
    return { rows: [], issues: headerIssues };
  }

  const rows: Array<{ rowNumber: number; data: ParsedRow }> = [];
  for (let index = 1; index < matrix.length; index += 1) {
    const values = matrix[index];
    const data: ParsedRow = {};
    headers.forEach((header, columnIndex) => {
      if (header) data[header] = values[columnIndex] ?? "";
    });

    // Ignore rows that contain only a dropdown default (for example AUTO).
    // A row becomes an item when a required field or dimension is supplied.
    const hasItemData = [...requiredHeaders, ...optionalDimensionHeaders].some(
      (field) => textValue(data[field]) !== "",
    );
    if (!hasItemData) continue;
    rows.push({ rowNumber: index + 1, data });
  }

  return { rows, issues: [] };
}

function normalizeAndValidateRow(
  rowNumber: number,
  row: ParsedRow,
): { value?: NormalizedOrderItem; issues: ImportIssue[] } {
  const issues: ImportIssue[] = [];
  const name = textValue(row.name);

  if (!name) {
    issues.push({
      row: rowNumber,
      field: "name",
      message: "Name is required.",
    });
  } else if (name.length > 255) {
    issues.push({
      row: rowNumber,
      field: "name",
      message: "Name cannot exceed 255 characters.",
    });
  }

  const quantity = parseNumber(row.quantity);
  if (quantity === undefined || !Number.isInteger(quantity) || quantity <= 0) {
    issues.push({
      row: rowNumber,
      field: "quantity",
      message: "Quantity must be a positive integer.",
    });
  }

  const dimensions: Partial<
    Record<(typeof optionalDimensionHeaders)[number], number>
  > = {};
  for (const field of optionalDimensionHeaders) {
    const raw = row[field];
    if (raw === undefined || raw === null || textValue(raw) === "") continue;

    const value = parseNumber(raw);
    if (value === undefined || value <= 0) {
      issues.push({
        row: rowNumber,
        field,
        message: `${field} must be a positive number or blank.`,
      });
    } else {
      dimensions[field] = value;
    }
  }

  const strategyRaw = textValue(row.allocationStrategy).toUpperCase();
  let allocationStrategy: AllocationStrategy = AllocationStrategy.AUTO;
  if (strategyRaw) {
    if (!allocationStrategies.includes(strategyRaw as AllocationStrategy)) {
      issues.push({
        row: rowNumber,
        field: "allocationStrategy",
        message: `allocationStrategy must be one of: ${allocationStrategies.join(", ")}.`,
      });
    } else {
      allocationStrategy = strategyRaw as AllocationStrategy;
    }
  }

  if (issues.length > 0 || quantity === undefined || !name) {
    return { issues };
  }

  return {
    value: {
      name,
      quantity,
      allocationStrategy,
      ...dimensions,
    },
    issues: [],
  };
}

/**
 * Single Excel import method:
 * validates every row before writing, then creates all OrderItems in one transaction.
 * The workbook must contain an "Items Template" worksheet.
 */
export async function importOrderItemsFromExcel(
  orderId: string,
  buffer: Buffer,
) {
  const orderExists = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true },
  });

  if (!orderExists) {
    throw new Error("Order not found.");
  }

  const parsed = parseWorkbook(buffer);
  if (parsed.issues.length > 0) {
    return {
      imported: false as const,
      totalRows: 0,
      importedCount: 0,
      issues: parsed.issues,
    };
  }

  if (parsed.rows.length === 0) {
    return {
      imported: false as const,
      totalRows: 0,
      importedCount: 0,
      issues: [{ row: 2, message: "No order item data rows were found." }],
    };
  }

  const validItems: NormalizedOrderItem[] = [];
  const issues: ImportIssue[] = [];

  for (const entry of parsed.rows) {
    const result = normalizeAndValidateRow(entry.rowNumber, entry.data);
    issues.push(...result.issues);
    if (result.value) validItems.push(result.value);
  }

  if (issues.length > 0) {
    return {
      imported: false as const,
      totalRows: parsed.rows.length,
      importedCount: 0,
      issues,
    };
  }

  const created = await prisma.$transaction(
    async (tx) => {
      // Recheck the parent within the transaction to avoid writing to a missing order.
      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true },
      });
      if (!order) throw new Error("Order not found.");

      const lastItem = await tx.orderItem.findFirst({
        where: { orderId },
        orderBy: { itemNumber: "desc" },
        select: { itemNumber: true },
      });

      let nextItemNumber = (lastItem?.itemNumber ?? 0) + 1;
      const items = [];

      for (const item of validItems) {
        items.push(
          await tx.orderItem.create({
            data: {
              orderId,
              itemNumber: nextItemNumber++,
              name: item.name,
              quantity: item.quantity,
              allocationStrategy: item.allocationStrategy,
              overallWidth: item.overallWidth,
              overallHeight: item.overallHeight,
              overallDepth: item.overallDepth,
            },
          }),
        );
      }

      return items;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  return {
    imported: true as const,
    totalRows: parsed.rows.length,
    importedCount: created.length,
    data: created,
    issues: [] as ImportIssue[],
  };
}
