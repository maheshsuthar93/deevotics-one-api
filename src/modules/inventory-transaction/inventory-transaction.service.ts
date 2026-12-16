import {
  Prisma,
  type Sheet,
  type InventoryBalance,
} from "../../generated/client.js";
import { randomUUID } from "node:crypto";
import { prisma } from "../../config/prisma.js";
import {
  InventoryReferenceType,
  InventoryTransactionType,
} from "../../generated/browser.js";

export interface CreateInventoryTransactionInput {
  materialId?: string;
  hardwareId?: string;
  destinationWarehouseId?: string;
  warehouseId: string;

  quantityChange: number;

  transactionType: InventoryTransactionType;

  notes?: string;

  referenceType?: InventoryReferenceType;

  referenceId?: string;
}

/**
 * Get all inventory transactions.
 */
export const getInventoryTransactions = async (
  companyId: string,
  page: number,
  limit: number,
  search?: string,
) => {
  const where = {
    warehouse: { companyId },
    ...(search
      ? {
          OR: [
            ...Object.values(InventoryTransactionType)
              .filter((t) => t.includes(search.toUpperCase()))
              .map((transactionType) => ({ transactionType })),
            { notes: { contains: search, mode: "insensitive" as const } },
            {
              material: {
                name: { contains: search, mode: "insensitive" as const },
              },
            },
            {
              hardware: {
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
    prisma.inventoryTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        material: {
          select: {
            id: true,
            name: true,
            code: true,
            unit: true,
          },
        },
        hardware: {
          select: {
            id: true,
            name: true,
            code: true,
            unit: true,
          },
        },
        warehouse: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    }),
    prisma.inventoryTransaction.count({ where }),
  ]);
  return {
    data,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
};

/**
 * Get transaction by ID.
 */
export const getInventoryTransactionById = async (
  id: string,
  companyId: string,
) => {
  return prisma.inventoryTransaction.findFirst({
    where: { id, warehouse: { companyId } },
    include: {
      material: {
        select: {
          id: true,
          name: true,
          code: true,
          unit: true,
        },
      },
      hardware: {
        select: {
          id: true,
          name: true,
          code: true,
          unit: true,
        },
      },
      warehouse: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
};

/**
 * Create inventory transaction.
 *
 * quantityChange must ALWAYS be positive.
 *
 * Transaction type determines the balance movement.
 */
type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;
export class StockError extends Error {}
export function quantity(
  value: Prisma.Decimal | number | string,
  unit: string,
  allowZero = false,
) {
  const q = new D(value);
  if (
    !q.isFinite() ||
    q.lt(0) ||
    (!allowZero && q.eq(0)) ||
    q.gte("100000000000") ||
    q.dp() > 3
  )
    throw new StockError("Invalid stock quantity (up to three decimal places)");
  if (!["METER", "KG", "SQM", "SQFT"].includes(unit) && !q.isInteger())
    throw new StockError("This unit requires a whole number");
  return q;
}
export const stockView = (b: InventoryBalance) => ({
  ...b,
  available: b.onHand.minus(b.reserved),
  lowStock: b.onHand.minus(b.reserved).lte(b.minStock),
});
export async function warehouseForStock(
  tx: Tx,
  companyId: string,
  id: string,
  factoryId?: string,
) {
  const w = await tx.warehouse.findFirst({
    where: {
      id,
      companyId,
      factoryId,
      status: "ACTIVE",
      factory: { companyId, isActive: true },
    },
  });
  if (!w)
    throw new StockError("Warehouse not found or inactive for this factory");
  return w;
}
async function stockLock(tx: Tx, key: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key},0))`;
}
export async function setMinimum(
  tx: Tx,
  hardwareId: string,
  minStock: number,
  unit: string,
) {
  await tx.inventoryBalance.updateMany({
    where: { hardwareId },
    data: { minStock: quantity(minStock, unit, true) },
  });
}
// Lock both ends in a common order, including balances that do not exist yet.
export async function lockTransfer(
  tx: Tx,
  item: { hardwareId?: string; materialId?: string },
  from: string,
  to: string,
) {
  for (const warehouse of [from, to].sort())
    await stockLock(tx, balanceKey(item, warehouse));
}
function balanceKey(
  item: { hardwareId?: string; materialId?: string },
  warehouseId: string,
) {
  return JSON.stringify([
    item.hardwareId ?? null,
    item.materialId ?? null,
    warehouseId,
  ]);
}
type Movement = Omit<CreateInventoryTransactionInput, "quantityChange"> & {
  quantityChange: Prisma.Decimal | number | string;
  requestKey?: string;
  offcutBatch?: Sheet[];
};
export async function moveStock(
  tx: Tx,
  companyId: string,
  input: Movement,
  sheet?: Sheet,
) {
  const {
    warehouseId,
    materialId,
    hardwareId,
    transactionType: type,
    referenceId,
    referenceType,
  } = input;
  if (Boolean(materialId) === Boolean(hardwareId))
    throw new StockError("Choose exactly one inventory item");
  await warehouseForStock(tx, companyId, warehouseId);
  if (materialId && !sheet)
    await tx.$executeRaw`SELECT id FROM "Material" WHERE id=${materialId} AND "companyId"=${companyId} FOR SHARE`;
  if (hardwareId)
    await tx.$executeRaw`SELECT id FROM "Hardware" WHERE id=${hardwareId} AND "companyId"=${companyId} FOR SHARE`;
  const item = hardwareId
    ? await tx.hardware.findFirst({ where: { id: hardwareId, companyId } })
    : await tx.material.findFirst({ where: { id: materialId, companyId } });
  if (!item) throw new StockError("Stock item not found");
  if (
    sheet &&
    (sheet.companyId !== companyId ||
      sheet.materialId !== materialId ||
      sheet.warehouseId !== warehouseId)
  )
    throw new StockError("Invalid physical sheet");
  const batch = input.offcutBatch;
  if (batch && (
    !sheet || type !== "OFFCUT_IN" || batch.length !== input.quantityChange ||
    batch.some(row => row.type !== "OFFCUT" || row.companyId !== companyId ||
      row.materialId !== materialId || row.warehouseId !== warehouseId ||
      row.width !== sheet.width || row.height !== sheet.height)
  )) throw new StockError("Invalid offcut receipt");
  if (materialId && (item.unit !== "KG") !== Boolean(sheet))
    throw new StockError("Use physical sheets for sheet and area inventory");
  const where = hardwareId
    ? { hardwareId_warehouseId: { hardwareId, warehouseId } }
    : { materialId_warehouseId: { materialId: materialId!, warehouseId } };
  await stockLock(tx, balanceKey(input, warehouseId));
  const current = sheet
    ? null
    : await tx.inventoryBalance.findUnique({ where });
  let onHand = current?.onHand ?? new D(0),
    reserved = current?.reserved ?? new D(0);
  const outgoing = type.endsWith("_OUT") || type === "RELEASE";
  let amount = quantity(input.quantityChange, item.unit);
  if (sheet) {
    // SHEET measures full sheets. Keep the offcut event linked to the
    // physical piece without booking a full sheet in either direction.
    if (item.unit === "SHEET" && sheet.type === "OFFCUT") amount = new D(0);
    if (item.unit !== "SHEET")
      amount = amount
        .times(
          new D(sheet.width)
            .times(sheet.height)
            .div(item.unit === "SQM" ? 1000000 : "92903.04"),
        )
        .toDecimalPlaces(3);
    // Sum before rounding. Offcuts contribute area, never full-sheet counts.
    const [totals] = await tx.$queryRaw<
      { held: Prisma.Decimal; total: Prisma.Decimal }[]
    >`
      SELECT coalesce(sum(q),0)::numeric(14,3) total,
        coalesce(sum(q) FILTER (WHERE status IN ('RESERVED','IN_PRODUCTION')),0)::numeric(14,3) held
      FROM (SELECT status,CASE WHEN ${item.unit}='SHEET' THEN CASE WHEN type='FULL' THEN 1 ELSE 0 END
        ELSE width::numeric*height::numeric/CASE WHEN ${item.unit}='SQM' THEN 1000000 ELSE 92903.04 END END q
        FROM "Sheet" WHERE "materialId"=${materialId} AND "warehouseId"=${warehouseId}
        AND status IN ('AVAILABLE','RESERVED','IN_PRODUCTION')) physical`;
    onHand = totals!.total;
    reserved = totals!.held;
  } else {
    const consuming = [
      "PACKAGE_OUT",
      "PRODUCTION_OUT",
      "DAMAGE_OUT",
      "SCRAP_OUT",
    ].includes(type);
    if (type === "RESERVE") reserved = reserved.plus(amount);
    else if (type === "RELEASE" || consuming) {
      let held = new D(0);
      if (referenceId) {
        const movements = await tx.inventoryTransaction.aggregate({
          where: {
            hardwareId,
            materialId,
            warehouseId,
            referenceId,
            referenceType: referenceType ?? null,
            transactionType: {
              in: [
                "RESERVE",
                "RELEASE",
                "PACKAGE_OUT",
                "PRODUCTION_OUT",
                "DAMAGE_OUT",
                "SCRAP_OUT",
              ],
            },
          },
          _sum: { quantityChange: true },
        });
        held = D.max(0, movements._sum.quantityChange ?? 0);
      }
      if ((type === "RELEASE" || type === "PACKAGE_OUT") && held.lt(amount))
        throw new StockError("Insufficient reserved inventory");
      reserved = reserved.minus(D.min(amount, held));
    }
    if (type !== "RESERVE" && type !== "RELEASE")
      onHand = outgoing ? onHand.minus(amount) : onHand.plus(amount);
    if (reserved.lt(0) || onHand.lt(reserved))
      throw new StockError("Insufficient inventory");
  }
  const balance = await tx.inventoryBalance.upsert({
    where,
    create: { hardwareId, materialId, warehouseId, onHand, reserved },
    update: { onHand, reserved },
  });
  if (
    input.requestKey &&
    (await tx.inventoryTransaction.findUnique({
      where: { requestKey: input.requestKey },
    }))
  )
    throw new StockError("Movement already recorded");
  const movement = {
    hardwareId,
    materialId,
    warehouseId,
    transactionType: type,
    referenceType,
    referenceId,
    notes: input.notes,
    requestKey: input.requestKey,
  };
  // One balance recomputation per receipt. Split the rounded area across
  // linked pieces without losing precision in the batch total. The first
  // movement holds the unique retry key for the entire atomic receipt.
  if (batch) {
    const cumulative = (n: number) =>
      amount.times(n).div(batch.length).toDecimalPlaces(3);
    const transactions = await tx.inventoryTransaction.createManyAndReturn({
      data: batch.map((row, i) => ({
        ...movement,
        sheetId: row.id,
        quantityChange: cumulative(i + 1).minus(cumulative(i)),
        requestKey: i === 0 ? input.requestKey : null,
        notes: `Manual offcut · ${row.sheetCode} · ${row.width} × ${row.height} mm`,
      })),
    });
    return { transaction: transactions[0], balance: stockView(balance) };
  }
  const transaction = await tx.inventoryTransaction.create({
    data: {
      ...movement,
      sheetId: sheet && new D(input.quantityChange).eq(1) ? sheet.id : undefined,
      quantityChange: outgoing ? amount.neg() : amount,
      notes: input.notes ?? (sheet?.type === "OFFCUT" ? `Offcut · ${sheet.sheetCode}` : undefined),
    },
  });
  return { transaction, balance: stockView(balance) };
}
export const createInventoryTransaction = async (
  data: CreateInventoryTransactionInput,
  companyId: string,
) => {
  const { transactionType: type, destinationWarehouseId } = data;
  if (
    ["PACKAGE_OUT", "OFFCUT_IN", "TRANSFER_IN"].includes(type) ||
    data.referenceType === "PACKAGE" ||
    ("sheetId" in data && data.sheetId != null)
  )
    throw new StockError("Use the dedicated stock workflow");
  if (["RESERVE", "RELEASE"].includes(type) && !data.referenceId)
    throw new StockError("A reservation reference is required");
  const transfer = type === "TRANSFER_OUT";
  if (
    transfer &&
    (!destinationWarehouseId || destinationWarehouseId === data.warehouseId)
  )
    throw new StockError("Choose another destination warehouse");
  const referenceId = data.referenceId ?? randomUUID();
  return prisma.$transaction(async (tx) => {
    const requestKey = JSON.stringify([
      companyId,
      data.hardwareId ?? data.materialId,
      data.warehouseId,
      type,
      referenceId,
    ]);
    const movement = {
      ...data,
      referenceType: transfer
        ? InventoryReferenceType.TRANSFER
        : data.referenceType,
      referenceId,
      requestKey,
    };
    if (transfer)
      await lockTransfer(tx, data, data.warehouseId, destinationWarehouseId!);
    const result = await moveStock(tx, companyId, movement);
    if (!transfer) return result;
    const destination = await moveStock(tx, companyId, {
      ...movement,
      requestKey: undefined,
      warehouseId: destinationWarehouseId!,
      transactionType: "TRANSFER_IN",
    });
    return { ...result, destination };
  });
};
