import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/client.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";

type MachineQuery = {
  companyId: string;
  page: number;
  limit: number;
  search?: string;
  type?: Prisma.MachineWhereInput["type"];
  factoryId?: string;
  isActive?: boolean;
};

export const getMachines = async ({
  companyId,
  page,
  limit,
  search,
  type,
  factoryId,
  isActive,
}: MachineQuery) => {
  const where: Prisma.MachineWhereInput = {
    factory: { companyId },
    ...(factoryId ? { factoryId } : {}),
    ...(type ? { type } : {}),
    ...(isActive !== undefined ? { isActive } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { code: { contains: search, mode: "insensitive" } },
            { factory: { name: { contains: search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const skip = (page - 1) * limit;
  const [data, total] = await prisma.$transaction([
    prisma.machine.findMany({
      where,
      skip,
      take: limit,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      include: { factory: { select: { id: true, name: true, code: true } } },
    }),
    prisma.machine.count({ where }),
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

export const getMachineById = (id: string, companyId: string) =>
  prisma.machine.findFirst({
    where: { id, factory: { companyId } },
    include: { factory: { select: { id: true, name: true, code: true } } },
  });

const ensureFactoryBelongsToCompany = async (
  factoryId: string,
  companyId: string,
) => {
  const factory = await prisma.factory.findFirst({
    where: { id: factoryId, companyId },
    select: { id: true },
  });
  if (!factory) throw new Error("Factory not found");
};

export const createMachine = async (
  companyId: string,
  data: {
    name: string;
    type: Prisma.MachineUncheckedCreateInput["type"];
    kerf?: number;
    factoryId: string;
    isActive?: boolean;
  },
) => {
  return prisma.$transaction(async (tx) => {
    const factory = await tx.factory.findFirst({
      where: { id: data.factoryId, companyId },
      select: { id: true },
    });
    if (!factory) throw new Error("Factory not found");

    const sequence = await nextCompanyCodeSequence(
      tx,
      companyId,
      "machine",
    );
    const code = `MCH-${String(sequence).padStart(4, "0")}`;

    return tx.machine.create({
      data: { ...data, code },
      include: { factory: { select: { id: true, name: true, code: true } } },
    });
  });
};

export const updateMachine = async (
  id: string,
  companyId: string,
  data: Prisma.MachineUncheckedUpdateInput,
) => {
  const machine = await getMachineById(id, companyId);
  if (!machine) return null;

  if (typeof data.factoryId === "string") {
    await ensureFactoryBelongsToCompany(data.factoryId, companyId);
  }

  return prisma.machine.update({
    where: { id },
    data,
    include: { factory: { select: { id: true, name: true, code: true } } },
  });
};

export const deactivateMachine = async (id: string, companyId: string) => {
  const machine = await getMachineById(id, companyId);
  if (!machine) return null;

  return prisma.machine.update({
    where: { id },
    data: { isActive: false },
  });
};
