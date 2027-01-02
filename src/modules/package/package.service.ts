import {
  quantity,
  moveStock,
  StockError,
  warehouseForStock,
} from "../inventory-transaction/inventory-transaction.service.js";
import { prisma } from "../../config/prisma.js";
import { PackageStatus } from "../../generated/browser.js";
import { Prisma } from "../../generated/client.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";

/**
 * Package numbers are per order; package codes are per company.
 */
const packageInclude = {
  order: true,
  shipment: true,
  items: {
    include: {
      piece: {
        include: {
          part: {
            include: { orderItem: { select: { id: true, name: true } } },
          },
        },
      },
    },
  },
  packageHardware: { include: { hardware: true, warehouse: true } },
} satisfies Prisma.PackageInclude;

type Tx = Prisma.TransactionClient;
type PackageDimensions = {
  packOnSave?: boolean;
  weight?: number;
  length?: number;
  width?: number;
  height?: number;
};

const nextPackageIdentifiers = async (
  tx: Tx,
  orderId: string,
  companyId: string,
) => {
  const [maxNumber, codeSequence] = await Promise.all([
    tx.package.aggregate({ where: { orderId }, _max: { packageNumber: true } }),
    nextCompanyCodeSequence(tx, companyId, "packageCode"),
  ]);

  const packageNumber = (maxNumber._max.packageNumber ?? 0) + 1;
  const packageCode = `PKG-${String(codeSequence).padStart(4, "0")}`;
  return { packageNumber, packageCode };
};

const ensureShipmentBelongsToOrder = async (
  tx: Tx,
  shipmentId: string | null | undefined,
  orderId: string,
) => {
  await assertOrderOpen(tx, orderId);
  if (!shipmentId) return;
  const shipment = await tx.shipment.findUnique({
    where: { id: shipmentId },
    select: { id: true, orderId: true },
  });
  if (!shipment) throw new Error("Shipment not found");
  if (shipment.orderId !== orderId) {
    throw new Error("Shipment does not belong to this order");
  }
};

const validatePieceIds = async (
  tx: Tx,
  orderId: string,
  pieceIds: string[],
) => {
  if (new Set(pieceIds).size !== pieceIds.length) {
    throw new Error("Duplicate piece IDs are not allowed");
  }
  if (!pieceIds.length) return;

  const pieces = await tx.piece.findMany({
    where: {
      id: { in: pieceIds },
      isDeleted: false,
      part: { orderItem: { orderId } },
    },
    select: { id: true },
  });
  if (pieces.length !== pieceIds.length) {
    throw new Error(
      "One or more pieces do not exist, are deleted, or do not belong to this order",
    );
  }
};

const ensurePiecesAvailable = async (
  tx: Tx,
  pieceIds: string[],
  excludePackageId?: string,
) => {
  if (!pieceIds.length) return;
  const assigned = await tx.packageItem.findMany({
    where: {
      pieceId: { in: pieceIds },
      ...(excludePackageId ? { packageId: { not: excludePackageId } } : {}),
    },
    select: { pieceId: true },
  });
  if (assigned.length) {
    throw new Error(
      "One or more pieces have already been added to another package",
    );
  }
};

export const getPackages = async (
  companyId: string,
  filters?: {
    orderId?: string;
    shipmentId?: string;
  },
) =>
  prisma.package
    .findMany({
      where: {
        companyId,
        ...(filters?.orderId ? { orderId: filters.orderId } : {}),
        ...(filters?.shipmentId ? { shipmentId: filters.shipmentId } : {}),
      },
      include: {
        _count: {
          select: {
            items: true,
            packageHardware: true,
          },
        },
        items: {
          include: {
            piece: {
              select: {
                id: true,
                pieceCode: true,
              },
            },
          },
        },
        packageHardware: {
          include: {
            hardware: {
              select: {
                id: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    })
    .then((packages) =>
      packages.map(({ _count, ...pkg }) => ({
        ...pkg,
        itemsCount: _count.items,
        hardwareCount: _count.packageHardware,
      })),
    );

export const getPackageById = async (id: string) =>
  prisma.package.findUnique({ where: { id }, include: packageInclude });

export const createPackage = async (
  data: {
    referenceId?: string;
    orderId: string;
    shipmentId?: string | null;
  } & PackageDimensions & {
      pieceIds?: string[];
      hardwareItems?: Line[];
    },
  companyId: string,
) => {
  const {
    packOnSave,
    referenceId,
    pieceIds = [],
    hardwareItems = [],
    ...packageData
  } = data;
  if (pieceIds.length && hardwareItems.length) {
    throw new Error("Package cannot contain both physical pieces and hardware");
  }

  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: packageData.orderId, companyId },
      select: { id: true, companyId: true },
    });
    if (!order) throw new Error("Order not found");

    await ensureShipmentBelongsToOrder(
      tx,
      packageData.shipmentId,
      packageData.orderId,
    );
    await validatePieceIds(tx, packageData.orderId, pieceIds);
    await ensurePiecesAvailable(tx, pieceIds);
    for (const item of hardwareItems) {
      const hardware = await tx.hardware.findUnique({
        where: { id: item.hardwareId },
        select: { id: true, companyId: true, isActive: true },
      });
      if (!hardware || hardware.companyId !== order.companyId) {
        throw new Error("Hardware not found");
      }
      if (!hardware.isActive) throw new Error("Hardware is inactive");
    }

    const identifiers = await nextPackageIdentifiers(
      tx,
      packageData.orderId,
      order.companyId,
    );
    const created = await tx.package.create({
      data: {
        ...packageData,
        ...identifiers,
        companyId: order.companyId,
        status: PackageStatus.PACKING,
      },
    });

    if (pieceIds.length) {
      await tx.packageItem.createMany({
        data: pieceIds.map((pieceId) => ({ packageId: created.id, pieceId })),
      });
    }
    for (const [i, item] of hardwareItems.entries())
      await setLine(
        tx,
        created.id,
        item,
        false,
        i === 0 && referenceId
          ? JSON.stringify([companyId, "package", referenceId])
          : undefined,
      );
    if (packOnSave) return packInTransaction(tx, created.id);
    return tx.package.findUniqueOrThrow({
      where: { id: created.id },
      include: packageInclude,
    });
  });
};

export const updatePackage = async (
  id: string,
  data: {
    orderId?: string;
    shipmentId?: string | null;
  } & PackageDimensions & {
      pieceIds?: string[];
      hardwareItems?: Line[];
    },
) => {
  const { packOnSave, pieceIds, hardwareItems, ...packageData } = data;

  return prisma.$transaction(async (tx) => {
    await lockPackage(tx, id);
    const existing = await tx.package.findUnique({
      where: { id },
      include: { items: true, packageHardware: true },
    });
    if (!existing) throw new Error("Package not found");
    if (existing.status !== PackageStatus.PACKING) {
      throw new Error("Only packages in PACKING status can be modified");
    }

    const orderId = packageData.orderId ?? existing.orderId;
    if (packageData.orderId && packageData.orderId !== existing.orderId) {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        select: { id: true, companyId: true },
      });
      if (!order) throw new Error("Order not found");
      if (order.companyId !== existing.companyId) {
        throw new Error("Package cannot be moved to another company");
      }
      if (existing.items.length || existing.packageHardware.length) {
        throw new Error(
          "Remove package contents before changing the package order",
        );
      }
    }

    const shipmentId =
      packageData.shipmentId === undefined
        ? existing.shipmentId
        : packageData.shipmentId;
    await ensureShipmentBelongsToOrder(tx, shipmentId, orderId);

    if (pieceIds !== undefined) {
      if (
        existing.packageHardware.length &&
        pieceIds.length &&
        !hardwareItems
      ) {
        throw new Error(
          "Remove package hardware before adding physical pieces",
        );
      }
      await validatePieceIds(tx, orderId, pieceIds);
      await ensurePiecesAvailable(tx, pieceIds, id);
      await tx.packageItem.deleteMany({ where: { packageId: id } });
    }

    if (hardwareItems !== undefined) {
      const hasPieces =
        pieceIds !== undefined
          ? pieceIds.length > 0
          : existing.items.length > 0;
      if (hasPieces && hardwareItems.length) {
        throw new Error("Remove physical pieces before adding hardware");
      }
      for (const old of existing.packageHardware) {
        if (
          !hardwareItems.some(
            (l) =>
              l.hardwareId === old.hardwareId &&
              l.warehouseId === old.warehouseId,
          )
        )
          await setLine(tx, id, {
            hardwareId: old.hardwareId,
            warehouseId: old.warehouseId,
            quantity: 0,
          });
      }
      for (const item of hardwareItems) await setLine(tx, id, item);
    }

    // Release old hardware reservations before inserting replacement pieces.
    if (pieceIds?.length) {
      await tx.packageItem.createMany({
        data: pieceIds.map((pieceId) => ({ packageId: id, pieceId })),
      });
    }
    await tx.package.update({ where: { id }, data: packageData });
    if (packOnSave) return packInTransaction(tx, id);
    return tx.package.findUniqueOrThrow({
      where: { id },
      include: packageInclude,
    });
  });
};

export const deletePackage = async (id: string) =>
  prisma.$transaction(async (tx) => {
    await lockPackage(tx, id);
    const existing = await tx.package.findUnique({
      where: { id },
      include: { items: true, packageHardware: true },
    });
    if (!existing) throw new Error("Package not found");
    if (existing.status !== PackageStatus.PACKING) {
      throw new Error("Only packages in PACKING status can be deleted");
    }
    if (existing.items.length || existing.packageHardware.length) {
      throw new Error("Remove package contents before deleting the package");
    }
    return tx.package.delete({ where: { id } });
  });

type Line = { hardwareId: string; warehouseId: string; quantity: number };
// Serialize packing with dispatch, including unassigned order packages.
async function assertOrderOpen(tx: Tx, orderId: string) {
  const rows = await tx.$queryRaw<
    { status: string }[]
  >`SELECT status FROM "Shipment" WHERE "orderId"=${orderId} FOR UPDATE`;
  if (rows.some((row) => row.status !== "PENDING"))
    throw new Error("Cannot modify packages unless the shipment is pending");
}
async function lockPackage(tx: Tx, id: string) {
  const pkg = await tx.package.findUnique({
    where: { id },
    select: { orderId: true },
  });
  if (pkg) await assertOrderOpen(tx, pkg.orderId);
  await tx.$executeRaw`SELECT id FROM "Package" WHERE id=${id} FOR UPDATE`;
}
async function setLine(
  tx: Tx,
  packageId: string,
  line: Line,
  adding = false,
  requestKey?: string,
) {
  const { hardwareId, warehouseId } = line;
  const pkg = await tx.package.findUniqueOrThrow({
    where: { id: packageId },
    include: { order: true, items: true },
  });
  if (pkg.status !== "PACKING" || pkg.items.length)
    throw new StockError(
      "Only empty or hardware packages in PACKING can be edited",
    );
  await warehouseForStock(tx, pkg.companyId, warehouseId, pkg.order.factoryId);
  const hardware = await tx.hardware.findFirst({
    where: { id: hardwareId, companyId: pkg.companyId },
  });
  if (!hardware) throw new StockError("Hardware not found");
  const where = {
    packageId_hardwareId_warehouseId: { packageId, hardwareId, warehouseId },
  };
  const existing = await tx.packageHardware.findUnique({ where });
  if (existing && adding)
    throw new StockError("Hardware already added. Update its quantity.");
  const target = quantity(line.quantity, hardware.unit, true);
  const diff = target.minus(existing?.quantity ?? 0);
  if (diff.isZero()) return existing;
  if (diff.gt(0) && !hardware.isActive)
    throw new StockError("Hardware is inactive");
  await moveStock(tx, pkg.companyId, {
    hardwareId,
    warehouseId,
    quantityChange: diff.abs(),
    requestKey,
    transactionType: diff.gt(0) ? "RESERVE" : "RELEASE",
    referenceType: "PACKAGE",
    referenceId: packageId,
  });
  if (target.isZero()) return tx.packageHardware.delete({ where });
  return tx.packageHardware.upsert({
    where,
    create: { packageId, ...line },
    update: { quantity: target },
  });
}
export const addPackageHardware = (
  id: string,
  hardwareId: string,
  quantity: number,
  warehouseId: string,
) =>
  prisma.$transaction(async (tx) => {
    await lockPackage(tx, id);
    return setLine(tx, id, { hardwareId, warehouseId, quantity }, true);
  });
export const updatePackageHardware = (
  id: string,
  hardwareId: string,
  quantity: number,
  warehouseId?: string,
) =>
  prisma.$transaction(async (tx) => {
    await lockPackage(tx, id);
    const rows = await tx.packageHardware.findMany({
      where: { packageId: id, hardwareId, warehouseId },
    });
    if (rows.length !== 1)
      throw new StockError("Select one existing hardware warehouse");
    return setLine(tx, id, {
      hardwareId,
      quantity,
      warehouseId: rows[0].warehouseId,
    });
  });
export const removePackageHardware = (
  id: string,
  hardwareId: string,
  warehouseId?: string,
) => updatePackageHardware(id, hardwareId, 0, warehouseId);

export const packPackage = async (packageId: string) =>
  prisma.$transaction(async (tx) => {
    await lockPackage(tx, packageId);
    return packInTransaction(tx, packageId);
  });

async function packInTransaction(tx: Tx, packageId: string) {
  const pkg = await tx.package.findUnique({
    where: { id: packageId },
    include: { items: true, packageHardware: true },
  });
  if (!pkg) throw new Error("Package not found");
  if (pkg.status !== PackageStatus.PACKING)
    throw new Error("Only packages in PACKING status can be packed");
  const hasPieces = pkg.items.length > 0;
  const hasHardware = pkg.packageHardware.length > 0;
  if (!hasPieces && !hasHardware)
    throw new Error("Package must contain physical pieces or hardware");
  if (hasPieces && hasHardware)
    throw new Error("Package cannot contain both physical pieces and hardware");
  const owner = await tx.order.findUniqueOrThrow({
    where: { id: pkg.orderId },
  });
  for (const line of pkg.packageHardware) {
    await warehouseForStock(
      tx,
      pkg.companyId,
      line.warehouseId,
      owner.factoryId,
    );
    await moveStock(tx, pkg.companyId, {
      hardwareId: line.hardwareId,
      warehouseId: line.warehouseId,
      quantityChange: line.quantity,
      transactionType: "PACKAGE_OUT",
      referenceType: "PACKAGE",
      referenceId: packageId,
    });
  }
  return tx.package.update({
    where: { id: packageId, status: "PACKING" },
    data: { status: PackageStatus.PACKED },
    include: packageInclude,
  });
}

export const loadPackage = async (packageId: string, warehouseId: string) =>
  prisma.$transaction(async (tx) => {
    await lockPackage(tx, packageId);
    const pkg = await tx.package.findUnique({
      where: { id: packageId },
      include: { items: true, packageHardware: true },
    });
    if (!pkg) throw new Error("Package not found");
    if (pkg.status !== PackageStatus.PACKED)
      throw new Error("Only PACKED packages can be loaded");
    const hasPieces = pkg.items.length > 0;
    const hasHardware = pkg.packageHardware.length > 0;
    if (!hasPieces && !hasHardware)
      throw new Error("Package must contain physical pieces or hardware");
    if (hasPieces && hasHardware)
      throw new Error(
        "Package cannot contain both physical pieces and hardware",
      );

    const order = await tx.order.findUniqueOrThrow({
      where: { id: pkg.orderId },
    });
    await warehouseForStock(tx, pkg.companyId, warehouseId, order.factoryId);
    return tx.package.update({
      where: { id: packageId, status: PackageStatus.PACKED },
      data: { status: PackageStatus.LOADED },
      include: packageInclude,
    });
  });
