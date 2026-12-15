import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/client.js";
import { enforceFactoryLicense } from "../subscription/subscription.service.js";
import { runSerializable } from "../subscription/serializable-transaction.js";

export const getFactories = async (companyId: string) => {
  return prisma.factory.findMany({
    where: { companyId },
    orderBy: {
      name: "asc",
    },
    include: {
      _count: {
        select: {
          warehouses: true,
          orders: true,
        },
      },
    },
  });
};

export const getFactoryById = async (id: string, companyId: string) => {
  return prisma.factory.findFirst({
    where: {
      id,
      companyId,
    },
    include: {
      _count: {
        select: {
          warehouses: true,
          orders: true,
        },
      },
    },
  });
};

export const createFactory = async (
  companyId: string,
  data: Omit<Prisma.FactoryUncheckedCreateInput, "companyId" | "code">,
) => {
  return runSerializable(async (tx) => {
    if (!await tx.company.findUnique({ where: { id: companyId }, select: { id: true } })) {
      throw new Error("Company not found");
    }
    const factories = await tx.factory.findMany({
      where: { companyId, code: { startsWith: "FAC-" } },
      select: { code: true },
    });
    const highestSequence = factories.reduce((highest, factory) => {
      const match = /^FAC-(\d+)$/.exec(factory.code ?? "");
      return match ? Math.max(highest, Number(match[1])) : highest;
    }, 0);
    if (data.isActive !== false) await enforceFactoryLicense(tx, companyId);
    return tx.factory.create({
      data: {
        ...data,
        companyId,
        code: `FAC-${String(highestSequence + 1).padStart(4, "0")}`,
      },
    });
  });
};

export const updateFactory = async (
  id: string,
  companyId: string,
  data: Prisma.FactoryUpdateInput,
) => {
  return runSerializable(async (tx) => {
    const current = await tx.factory.findFirst({ where: { id, companyId } });
    if (!current) throw new Error("Factory not found");
    const activating = (data as { isActive?: boolean }).isActive === true && !current.isActive;
    if (activating) await enforceFactoryLicense(tx, companyId);
    return tx.factory.update({ where: { id }, data });
  });
};

export const deleteFactory = async (id: string, companyId: string) => {
  return prisma.factory.delete({
    where: {
      id,
      companyId,
    },
  });
};
