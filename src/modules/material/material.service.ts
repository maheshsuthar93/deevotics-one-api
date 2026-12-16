import { prisma } from "../../config/prisma.js";
import {
  MaterialBrand,
  MaterialColor,
  MaterialFinish,
  MaterialType,
  Prisma,
} from "../../generated/client.js";
import type { MaterialInput } from "./material.validation.js";

const brandLabels: Record<string, string> = {
  GREENPANEL: "Greenpanel",
  GREENPLY: "Greenply",
  CENTURYPLY: "CenturyPly",
  ACTION_TESA: "Action TESA",
  ROYALE_TOUCHE: "Royale Touche",
};

function options(
  values: Record<string, string>,
  labels: Record<string, string> = {},
) {
  return Object.fromEntries(Object.values(values).map(value => [
    value,
    labels[value] ?? value.split("_").map(word =>
      word.charAt(0) + word.slice(1).toLowerCase()).join(" "),
  ]));
}

export const materialMetadata = {
  brand: options(MaterialBrand, brandLabels),
  color: options(MaterialColor),
  finish: options(MaterialFinish),
};

// Keep enum keys for edits and expose the same labels for read-only consumers.
export function materialResponse<T extends Pick<MaterialInput, "brand" | "color" | "finish">>(row: T) {
  const fields = ["brand", "color", "finish"] as const;
  return {
    ...row,
    attributeLabels: fields.flatMap(field => {
      const value = row[field];
      return value ? [materialMetadata[field][value]] : [];
    }),
  };
}

function matchingOptions<T extends string>(values: Record<string, T>, search: string) {
  const normalize = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");
  const term = normalize(search);
  return Object.values(values).filter(value => term && normalize(value).includes(term));
}

export function isDuplicateMaterial(error: unknown) {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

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
        { brand: { in: matchingOptions(MaterialBrand, search) } },
        { designCode: { contains: search, mode: "insensitive" } },
        { color: { in: matchingOptions(MaterialColor, search) } },
        { finish: { in: matchingOptions(MaterialFinish, search) } },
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

export const createMaterial = async (companyId: string, data: MaterialInput) =>
  prisma.$transaction(async tx => {
    // Serialize code allocation per company and material type. The database
    // independently enforces specification uniqueness on inserts and edits.
    const key = JSON.stringify(["materialCode", companyId, data.type]);
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const code = await generateMaterialCode(tx, data.type, companyId);
    return tx.material.create({ data: { ...data, companyId, code } });
  });

export const getMaterialById = async (id: string, companyId: string) => {
  return prisma.material.findFirst({ where: { id, companyId } });
};

export const updateMaterial = async (
  id: string,
  companyId: string,
  data: Partial<MaterialInput>,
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
    const changed = identity.some(k => {
      if (data[k] === undefined) return false;
      if (k === "designCode" || k === "specification") {
        const normalize = (v?: string | null) =>
          (v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
        return normalize(data[k]) !== normalize(material[k]);
      }
      return data[k] !== material[k];
    });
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

const generateMaterialCode = async (
  tx: Prisma.TransactionClient,
  type: MaterialType,
  companyId: string,
): Promise<string> => {
  const prefix = MATERIAL_CODE_PREFIX[type];

  const lastMaterial = await tx.material.findFirst({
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
