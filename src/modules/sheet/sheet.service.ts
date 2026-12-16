import { prisma } from "../../config/prisma.js";
import {
  InventoryTransactionType,
  SheetStatus,
  SheetType,
} from "../../generated/browser.js";
import { Prisma } from "../../generated/client.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";

import { randomUUID } from "node:crypto";
import {
  lockTransfer,
  moveStock,
  StockError,
  warehouseForStock,
} from "../inventory-transaction/inventory-transaction.service.js";
import type { Sheet, GrainDirection } from "../../generated/client.js";
type CreateFullSheetInput = {
  materialId: string;
  warehouseId: string;
  width: number;
  height: number;
  grainDirection?: GrainDirection;
  quantity?: number;
  notes?: string;
  referenceId?: string;
};

type CreateOffcutSheetInput = {
  parentId: string;
  remainingAreaId: string;
  width: number;
  height: number;
  notes?: string;
};

type SheetActionInput = {
  notes?: string;
  referenceId?: string;
};

type TransferSheetInput = {
  sourceWarehouseId: string;
  referenceId?: string;
  warehouseId: string;
  notes?: string;
};

/**
 * Generate the next sheet code.
 *
 * Example:
 * SHEET-0001
 * SHEET-0002
 * SHEET-0003
 */
export const generateSheetCode = async (
  tx: Prisma.TransactionClient,
  companyId: string,
): Promise<string> => {
  const sequence = await nextCompanyCodeSequence(tx, companyId, "sheetCode");
  return `SHEET-${String(sequence).padStart(4, "0")}`;
};

/**
 * Get all physical sheets.
 */
export const getSheets = async (
  companyId: string,
  page: number,
  limit: number,
  search?: string,
  warehouseId?: string,
  type?: SheetType,
) => {
  const where = {
    companyId,
    warehouseId,
    type,
    warehouse: { companyId },
    material: { companyId },
    ...(search
      ? {
          OR: [
            { sheetCode: { contains: search, mode: "insensitive" as const } },
            {
              material: {
                name: { contains: search, mode: "insensitive" as const },
              },
            },
            {
              warehouse: {
                name: { contains: search, mode: "insensitive" as const },
              },
            },
          ],
        }
      : {}),
  };
  const [data, total] = await Promise.all([
    prisma.sheet.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        material: true,
        warehouse: true,
        parent: true,
        optimizationSheets: {
          where: { layout: { status: { in: ["IN_PRODUCTION", "SELECTED"] } } },
          select: {
            width: true,
            remainingAreas: {
              where: { status: "PENDING" },
              select: { id: true, x: true, y: true, width: true, height: true },
            },
          },
        },
      },
    }),
    prisma.sheet.count({ where }),
  ]);
  const rows = data.map(({ optimizationSheets, ...sheet }) => ({
    ...sheet,
    layoutManaged: optimizationSheets.length > 0,
    remainingAreas:
      sheet.status !== "IN_PRODUCTION"
        ? []
        : optimizationSheets.flatMap((plan) =>
            plan.remainingAreas.map((area) =>
              plan.width === sheet.width
                ? area
                : {
                    ...area,
                    width: area.height,
                    height: area.width,
                    x: area.y,
                    y: area.x,
                  },
            ),
          ),
  }));
  return {
    data: rows,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

/**
 * Get a single physical sheet.
 */
export const getSheetById = async (id: string, companyId: string) => {
  return prisma.sheet.findFirst({
    where: { id, companyId, warehouse: { companyId }, material: { companyId } },
    include: {
      material: true,
      warehouse: true,
      parent: true,
      offcuts: true,
      optimizationSheets: {
        include: {
          layout: true,
        },
      },
    },
  });
};

/**
 * Create full physical sheets.
 *
 * This represents receiving physical sheets into inventory.
 *
 * Inventory:
 *   onHand + quantity
 *
 * Transaction:
 *   PURCHASE_IN
 */
export const createFullSheets = async (
  data: CreateFullSheetInput,
  companyId: string,
) => {
  return receiveSheets(data, companyId, SheetType.FULL);
};

export const registerOffcuts = (
  data: Omit<CreateFullSheetInput, "grainDirection" | "notes"> & { referenceId: string },
  companyId: string,
) => receiveSheets(data, companyId, SheetType.OFFCUT);

async function receiveSheets(
  data: CreateFullSheetInput,
  companyId: string,
  type: SheetType,
) {
  const manual = type === SheetType.OFFCUT;
  const quantity = data.quantity ?? 1;

  if (!(data.width > 0 && data.height > 0))
    throw new StockError("Sheet dimensions must be positive in mm");
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error("Quantity must be a positive integer");
  }

  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT id FROM "Material" WHERE id=${data.materialId} AND "companyId"=${companyId} FOR SHARE`;
      const material = await tx.material.findFirst({
        where: { id: data.materialId, companyId },
      });

      if (
        !material?.isActive ||
        !material.thickness ||
        material.unit === "KG"
      ) {
        throw new StockError(
          "Material with positive thickness and sheet or area unit required",
        );
      }

      const warehouse = await tx.warehouse.findFirst({
        where: { id: data.warehouseId, companyId },
      });

      if (!warehouse) {
        throw new Error("Warehouse not found");
      }

      const referenceId = data.referenceId ?? randomUUID();
      const last = await nextCompanyCodeSequence(
        tx,
        companyId,
        "sheetCode",
        quantity,
      );
      const rows = await tx.sheet.createManyAndReturn({
        data: Array.from({ length: quantity }, (_, i) => ({
          sheetCode:
            "SHEET-" + String(last - quantity + i + 1).padStart(4, "0"),
          companyId,
          materialId: data.materialId,
          warehouseId: data.warehouseId,
          width: data.width,
          height: data.height,
          grainDirection: data.grainDirection ?? material.grainDirection,
          type,
          parentId: null,
          status: SheetStatus.AVAILABLE,
        })),
      });
      const createdSheets = rows.map((row) => ({
        ...row,
        material,
        warehouse,
      }));
      const result = await moveStock(
        tx,
        companyId,
        {
          warehouseId: data.warehouseId,
          materialId: data.materialId,
          quantityChange: quantity,
          offcutBatch: manual ? rows : undefined,
          transactionType: manual ? "OFFCUT_IN" : "PURCHASE_IN",
          referenceType: manual ? "STOCK_COUNT" : "PURCHASE_ORDER",
          referenceId,
          notes: data.notes,
          requestKey: JSON.stringify([companyId, manual ? "manual-offcuts" : "receipt", referenceId]),
        },
        createdSheets[0],
      );
      return { sheets: createdSheets, inventory: result.balance };
    },
    { timeout: 30000 },
  );
}
export { StockError };
type Tx = Prisma.TransactionClient;
export async function classifyArea(
  tx: Tx,
  id: string,
  status: "OFFCUT" | "SCRAP",
  companyId: string,
  input?: CreateOffcutSheetInput,
) {
  const area = await tx.optimizationRemainingArea.findFirst({
    where: {
      id,
      optimizationSheet: {
        layout: { materialGroup: { optimization: { companyId } } },
      },
    },
    include: {
      optimizationSheet: {
        include: {
          sheet: true,
          layout: true,
          layoutItems: true,
          remainingAreas: true,
        },
      },
    },
  });
  if (!area) throw new StockError("REMAINING_AREA_NOT_FOUND");
  const plan = area.optimizationSheet,
    parent = plan.sheet;
  if (
    !parent ||
    parent.companyId !== companyId ||
    !["IN_PRODUCTION", "COMPLETED"].includes(plan.layout.status) ||
    !["IN_PRODUCTION", "USED"].includes(parent.status)
  )
    throw new StockError("PHYSICAL_SHEET_NOT_ALLOCATED");
  const rotated = plan.width !== parent.width;
  const width = rotated ? area.height : area.width,
    height = rotated ? area.width : area.height;
  if (
    input &&
    (input.parentId !== parent.id ||
      input.width !== width ||
      input.height !== height)
  )
    throw new StockError("Use the exact remaining area");
  const { x, y } = area;
  if (
    status === "OFFCUT" &&
    (x < 0 ||
      y < 0 ||
      width <= 0 ||
      height <= 0 ||
      x + area.width > plan.width ||
      y + area.height > plan.height ||
      [...plan.layoutItems, ...plan.remainingAreas].some(
        (r) =>
          r.id !== area.id &&
          r.x < x + area.width &&
          r.y < y + area.height &&
          x < r.x + r.width &&
          y < r.y + r.height,
      ))
  )
    throw new StockError("Invalid or overlapping remaining area");
  const claimed = await tx.optimizationRemainingArea.updateMany({
    where: { id, status: "PENDING" },
    data: { status },
  });
  if (!claimed.count) throw new StockError("REMAINING_AREA_ALREADY_PROCESSED");
  if (status === "SCRAP") return { status, offcutSheet: null };
  const offcutSheet = await tx.sheet.create({
    data: {
      sheetCode: await generateSheetCode(tx, companyId),
      companyId,
      materialId: parent.materialId,
      warehouseId: parent.warehouseId,
      width,
      height,
      grainDirection: parent.grainDirection,
      type: "OFFCUT",
      parentId: parent.id,
      status: parent.status === "USED" ? "AVAILABLE" : "PENDING",
    },
  });
  if (parent.status === "USED")
    await recordSheet(
      tx,
      offcutSheet,
      "OFFCUT_IN",
      { referenceId: plan.layoutId },
      plan.layoutId,
    );
  return { status, offcutSheet };
}
export const createOffcutSheet = (
  data: CreateOffcutSheetInput,
  companyId: string,
) =>
  prisma.$transaction(
    async (tx) =>
      (await classifyArea(tx, data.remainingAreaId, "OFFCUT", companyId, data))
        .offcutSheet,
  );
function recordSheet(
  tx: Tx,
  sheet: Sheet,
  transactionType: InventoryTransactionType,
  data: SheetActionInput,
  layoutId?: string,
) {
  const transfer = transactionType.startsWith("TRANSFER");
  return moveStock(
    tx,
    sheet.companyId,
    {
      warehouseId: sheet.warehouseId,
      materialId: sheet.materialId,
      quantityChange: 1,
      transactionType,
      notes: data.notes,
      referenceType: layoutId
        ? "OPTIMIZATION_LAYOUT"
        : transfer
          ? "TRANSFER"
          : "STOCK_COUNT",
      referenceId: layoutId ?? data.referenceId ?? sheet.id,
      requestKey:
        !layoutId && data.referenceId
          ? JSON.stringify([
              sheet.companyId,
              sheet.id,
              transactionType,
              data.referenceId,
            ])
          : undefined,
    },
    sheet,
  );
}
const transitions = {
  RESERVE: ["AVAILABLE", "RESERVED"],
  RELEASE: ["RESERVED", "AVAILABLE"],
  START: ["RESERVED", "IN_PRODUCTION"],
  PRODUCTION_OUT: ["IN_PRODUCTION", "USED"],
  SCRAP_OUT: ["AVAILABLE", "SCRAPPED"],
} as const;
export async function changeSheet(
  tx: Tx,
  id: string,
  companyId: string,
  action: keyof typeof transitions,
  data: SheetActionInput = {},
  layoutId?: string,
) {
  const [from, status] = transitions[action];
  const sheet = await tx.sheet.findFirst({
    where: { id, companyId, status: from },
    include: {
      optimizationSheets: {
        where: { layout: { status: { in: ["SELECTED", "IN_PRODUCTION"] } } },
      },
    },
  });
  if (!sheet)
    throw new StockError("Sheet not found or invalid status transition");
  const owners = sheet.optimizationSheets;
  if (
    owners.length > 1 ||
    owners[0]?.layoutId !== (action === "RESERVE" ? undefined : layoutId)
  )
    throw new StockError("Use the owning layout to change this reservation");
  const changed = await tx.sheet.updateMany({
    where: { id, companyId, status: from, warehouseId: sheet.warehouseId },
    data: { status },
  });
  if (!changed.count) throw new StockError("Sheet changed concurrently");
  const updated = await tx.sheet.findUniqueOrThrow({
    where: { id },
    include: { material: true, warehouse: true },
  });
  if (action === "START") {
    await warehouseForStock(tx, companyId, sheet.warehouseId);
    return updated;
  }
  let result = await recordSheet(tx, updated, action, data, layoutId);
  if (action === "PRODUCTION_OUT") {
    const children = await tx.sheet.updateManyAndReturn({
      where: { parentId: id, companyId, type: "OFFCUT", status: "PENDING" },
      data: { status: "AVAILABLE" },
    });
    for (const child of children)
      result = await recordSheet(tx, child, "OFFCUT_IN", data, layoutId);
  }
  return { sheet: updated, inventory: result.balance };
}
const actionFor =
  (action: keyof typeof transitions) =>
  (id: string, companyId: string, data: SheetActionInput = {}) =>
    prisma.$transaction((tx) => changeSheet(tx, id, companyId, action, data));
export const reserveSheet = actionFor("RESERVE"),
  releaseSheet = actionFor("RELEASE"),
  startProduction = actionFor("START"),
  consumeSheet = actionFor("PRODUCTION_OUT"),
  scrapSheet = actionFor("SCRAP_OUT");
export const transferSheet = (
  id: string,
  companyId: string,
  data: TransferSheetInput,
) =>
  prisma.$transaction(async (tx) => {
    const source = await tx.sheet.findFirst({
      where: {
        id,
        companyId,
        status: "AVAILABLE",
        warehouseId: data.sourceWarehouseId,
      },
    });
    if (!source || source.warehouseId === data.warehouseId)
      throw new StockError("Invalid transfer source or destination");
    await warehouseForStock(tx, companyId, data.warehouseId);
    await lockTransfer(tx, source, source.warehouseId, data.warehouseId);
    const sheet = await tx.sheet.update({
      where: {
        id,
        companyId,
        status: "AVAILABLE",
        warehouseId: source.warehouseId,
      },
      data: { warehouseId: data.warehouseId },
    });
    const ref = { ...data, referenceId: data.referenceId ?? randomUUID() };
    const out = await recordSheet(tx, source, "TRANSFER_OUT", ref);
    const incoming = await recordSheet(tx, sheet, "TRANSFER_IN", ref);
    return {
      sheet,
      sourceInventory: out.balance,
      destinationInventory: incoming.balance,
    };
  });
