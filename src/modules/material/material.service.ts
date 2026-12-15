import { prisma } from "../../config/prisma.js";
import { MaterialType, Prisma } from "../../generated/browser.js";

export const getMaterials = async (
  companyId: string,
  page = 1,
  limit = 20,
  search?: string,
) => {
  const skip = (page - 1) * limit;
  const where: Prisma.MaterialWhereInput = {
    companyId,
    ...(search && {
      OR: [
        { brand: { contains: search, mode: "insensitive" } },
        { designCode: { contains: search, mode: "insensitive" } },
        { color: { contains: search, mode: "insensitive" } },
        { finish: { contains: search, mode: "insensitive" } },
        { name: { contains: search, mode: "insensitive" } },
        { code: { contains: search, mode: "insensitive" } },
      ],
    }),
  };

  const [data, total] = await prisma.$transaction([
    prisma.material.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.material.count({ where }),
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

export const getMaterialDropdownOptions = async (companyId: string) => {
  return prisma.material.findMany({
    where: { companyId, isActive: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      code: true,
      type: true,
      thickness: true,
      brand: true,
      color: true,
      finish: true,
      designCode: true,
      specification: true,
      defaultWidth: true,
      defaultHeight: true,
      grainDirection: true,
      unit: true,
    },
  });
};

export const createMaterial = async (companyId: string, data: any) => {
  return prisma.material.create({
    data: {
      ...data,
      companyId,
    },
  });
};

export const getMaterialById = async (id: string, companyId: string) => {
  return prisma.material.findFirst({ where: { id, companyId } });
};

export const updateMaterial = async (
  id: string,
  companyId: string,
  data: any,
) => {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Material" WHERE id=${id} AND "companyId"=${companyId} FOR UPDATE`;
    const material = await tx.material.findFirst({ where: { id, companyId } });
    if (!material) return null;

    const identity = [
      "type",
      "unit",
      "thickness",
      "brand",
      "color",
      "finish",
      "designCode",
      "specification",
      "grainDirection",
    ] as const;
    const changed = identity.some(
      (k) => data[k] !== undefined && data[k] !== material[k],
    );
    const updated = await tx.material.updateMany({
      where: {
        id,
        companyId,
        ...(changed
          ? {
              sheets: { none: {} },
              orderParts: { none: {} },
              inventoryItems: { none: {} },
              inventoryTransactions: { none: {} },
              optimizationGroups: { none: {} },
            }
          : {}),
      },
      data,
    });
    if (!updated.count)
      throw new Error(
        "Create a separate material for non-interchangeable stock",
      );
    return tx.material.findFirst({ where: { id, companyId } });
  });
};

export const deleteMaterial = async (id: string, companyId: string) => {
  const material = await getMaterialById(id, companyId);
  if (!material) return null;

  return prisma.material.delete({ where: { id } });
};

const MATERIAL_CODE_PREFIX: Record<MaterialType, string> = {
  MDF: "MDF",
  HDHMR: "HDH",
  PLYWOOD: "PLY",
  PARTICLE_BOARD: "PB",
  LAMINATE: "LAM",
  ACRYLIC: "ACR",
  ALUMINIUM: "ALU",
  OTHER: "OTH",
  GLASS: "GLASS",
  MIRROR: "MIRROR",
};

export const generateMaterialCode = async (
  type: MaterialType,
  companyId: string,
): Promise<string> => {
  const prefix = MATERIAL_CODE_PREFIX[type];

  const lastMaterial = await prisma.material.findFirst({
    where: {
      companyId,
      code: { startsWith: `${prefix}-` },
    },
    orderBy: { code: "desc" },
    select: { code: true },
  });

  const match = lastMaterial?.code.match(/-(\d+)$/);
  const nextNumber = match ? Number(match[1]) + 1 : 1;
  return `${prefix}-${String(nextNumber).padStart(6, "0")}`;
};
