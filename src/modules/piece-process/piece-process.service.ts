import { prisma } from "../../config/prisma.js";

export type CreatePieceProcessData = {
  pieceId: string;
  processTypeId: string;
};

export const getPieceProcesses = async (companyId: string) => {
  return prisma.pieceProcess.findMany({
    where: {
      processType: { companyId },
    },
    include: {
      piece: true,
      processType: true,
    },
    orderBy: {
      processType: {
        sequenceOrder: "asc",
      },
    },
  });
};

export const createPieceProcess = async (data: CreatePieceProcessData) => {
  return prisma.pieceProcess.create({
    data,
    include: {
      piece: true,
      processType: true,
    },
  });
};

export const getPieceProcessById = async (id: string, companyId: string) => {
  return prisma.pieceProcess.findFirst({
    where: {
      id,
      processType: { companyId },
    },
    include: {
      piece: true,
      processType: true,
    },
  });
};

export const deletePieceProcess = async (id: string, companyId: string) => {
  return prisma.pieceProcess.deleteMany({
    where: {
      id,
      processType: { companyId },
    },
  });
};
