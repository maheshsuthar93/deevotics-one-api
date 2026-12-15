import {
  StockError,
  moveStock,
  setMinimum,
  warehouseForStock,
} from "../inventory-transaction/inventory-transaction.service.js";
import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/client.js";

export interface GetHardwaresParams {
  companyId: string;
  page?: number;
  limit?: number;
  warehouseId?: string;
  type?: string;
  isActive?: boolean;
  search?: string;
}

export const getHardwares = async ({
  companyId,
  page = 1,
  limit = 20,
  warehouseId,
  type,
  isActive,
  search,
}: GetHardwaresParams) => {
  const skip = (page - 1) * limit;

  const where: Prisma.HardwareWhereInput = {
    companyId,
    ...(warehouseId && { inventoryBalances: { some: { warehouseId } } }),
    ...(type && { type: type as Prisma.HardwareWhereInput["type"] }),
    ...(isActive !== undefined && { isActive }),
    ...(search && {
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search, mode: "insensitive" } },
        { modelNumber: { contains: search, mode: "insensitive" } },
        { size: { contains: search, mode: "insensitive" } },
        { brand: { contains: search, mode: "insensitive" } },
        { finish: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const [data, total] = await prisma.$transaction([
    prisma.hardware.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      include: {
        inventoryBalances: {
          where: warehouseId ? { warehouseId } : undefined,
          include: { warehouse: { select: { id: true, name: true } } },
        },
      },
    }),

    prisma.hardware.count({
      where,
    }),
  ]);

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

export const getHardwareById = async (id: string, companyId: string) => {
  return prisma.hardware.findFirst({
    where: { id, companyId },
    include: {
      inventoryBalances: { include: { warehouse: true } },
      packageHardware: true,
    },
  });
};

type CreateHardwareInput = {
  companyId: string;
  name: string;
  code: string;
  type: Prisma.HardwareUncheckedCreateInput["type"];
  unit: Prisma.HardwareUncheckedCreateInput["unit"];
  warehouseId: string;
  modelNumber?: string | null;
  size?: string | null;
  brand?: string;
  finish?: string;
  specification?: string;
  minStock?: number;
  isActive?: boolean;
  quantity?: number;
  notes?: string;
  referenceId?: string;
};

export const createHardware = async (data: CreateHardwareInput) => {
  const quantity = data.quantity ?? 1;

  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.findUnique({
      where: {
        id: data.warehouseId,
      },
    });

    if (!warehouse || warehouse.companyId !== data.companyId) {
      throw new Error("Warehouse not found");
    }

    // 1. Create the hardware master record.
    const hardware = await tx.hardware.create({
      data: {
        name: data.name,
        code: data.code,
        type: data.type,
        unit: data.unit,
        companyId: data.companyId,
        brand: data.brand,
        modelNumber: data.modelNumber,
        size: data.size,
        finish: data.finish,
        specification: data.specification,
        isActive: data.isActive,
      },
    });

    const { balance } = await moveStock(tx, data.companyId, {
      hardwareId: hardware.id,
      warehouseId: data.warehouseId,
      quantityChange: quantity,
      transactionType: "OPENING_IN",
      referenceType: "STOCK_COUNT",
      referenceId: data.referenceId ?? hardware.id,
      notes: data.notes,
      requestKey: data.referenceId
        ? JSON.stringify([data.companyId, "opening", data.referenceId])
        : undefined,
    });
    if (data.minStock !== undefined)
      await setMinimum(tx, hardware.id, data.minStock, hardware.unit);
    // 5. Return hardware and updated inventory.
    const updatedHardware = await tx.hardware.findUniqueOrThrow({
      where: { id: hardware.id },
      include: {
        inventoryBalances: {
          where: { warehouseId: data.warehouseId },
          include: { warehouse: true },
        },
      },
    });

    return {
      ...updatedHardware,
      inventory: balance,
    };
  });
};

export const updateHardware = async (
  id: string,
  companyId: string,
  data: Prisma.HardwareUpdateInput & { minStock?: number },
) => {
  const { minStock, ...hardwareData } = data;
  const existingHardware = await prisma.hardware.findFirst({
    where: { id, companyId },
  });

  if (!existingHardware) {
    throw new Error("Hardware not found");
  }

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Hardware" WHERE id=${id} AND "companyId"=${companyId} FOR UPDATE`;
    if (
      hardwareData.unit !== undefined &&
      hardwareData.unit !== existingHardware.unit &&
      (await tx.hardware.count({
        where: {
          id,
          OR: [
            { inventoryBalances: { some: {} } },
            { inventoryTransactions: { some: {} } },
            { packageHardware: { some: {} } },
          ],
        },
      }))
    )
      throw new StockError(
        "Unit cannot change after inventory has been recorded",
      );
    const hardware = await tx.hardware.update({
      where: { id, companyId },
      data: hardwareData,
    });
    if (minStock !== undefined)
      await setMinimum(tx, id, minStock, hardware.unit);
    return tx.hardware.findUniqueOrThrow({
      where: { id },
      include: { inventoryBalances: { include: { warehouse: true } } },
    });
  });
};

export const deleteHardware = async (id: string, companyId: string) => {
  const existingHardware = await prisma.hardware.findFirst({
    where: { id, companyId },
  });

  if (!existingHardware) {
    throw new Error("Hardware not found");
  }

  return prisma.hardware.update({
    where: {
      id,
    },
    data: {
      isActive: false,
    },
  });
};
export const getAvailableHardwareForPackaging = async (
  warehouseId: string,
  companyId: string,
) => {
  await warehouseForStock(prisma, companyId, warehouseId);
  const hardwares = await prisma.hardware.findMany({
    where: {
      companyId,
      isActive: true,
      inventoryBalances: { some: { warehouseId } },
    },
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
      unit: true,
      brand: true,
      finish: true,
      specification: true,
      inventoryBalances: {
        where: { warehouseId },
        select: {
          onHand: true,
          reserved: true,
        },
      },
    },
    orderBy: {
      name: "asc",
    },
  });

  return hardwares
    .map((hardware) => {
      const inventory = hardware.inventoryBalances[0];

      const availableStock = inventory
        ? inventory.onHand.minus(inventory.reserved).toNumber()
        : 0;

      return {
        id: hardware.id,
        code: hardware.code,
        name: hardware.name,
        type: hardware.type,
        unit: hardware.unit,
        brand: hardware.brand,
        finish: hardware.finish,
        specification: hardware.specification,
        availableStock,
      };
    })
    .filter((hardware) => hardware.availableStock > 0);
};
