import { prisma } from "../../config/prisma.js";

type ProcessTypeData = {
  name: string;
  sequenceOrder: number;
};

export const getPieceProcessTypes = async (companyId: string) => {
  return prisma.processType.findMany({
    where: { companyId },
    orderBy: {
      sequenceOrder: "asc",
    },
  });
};

export const createPieceProcessType = async (
  companyId: string,
  data: ProcessTypeData,
) => {
  return prisma.processType.create({
    data: { ...data, companyId },
  });
};

export const getPieceProcessTypeById = async (
  id: string,
  companyId: string,
) => {
  return prisma.processType.findFirst({
    where: {
      id,
      companyId,
    },
  });
};

export const updatePieceProcessType = async (
  id: string,
  companyId: string,
  data: Partial<ProcessTypeData>,
) => {
  return prisma.processType.update({
    where: {
      id,
      companyId,
    },
    data,
  });
};

export const deletePieceProcessType = async (id: string, companyId: string) => {
  return prisma.processType.delete({
    where: {
      id,
      companyId,
    },
  });
};
