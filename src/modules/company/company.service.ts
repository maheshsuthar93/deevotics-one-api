import { prisma } from "../../config/prisma";
import { Prisma } from "../../generated/client";
import { defaultPieceProcessTypes } from "../piece-process-type/piece-process-type.defaults";

export const getCompanies = async () => {
  return prisma.company.findMany({
    orderBy: {
      name: "asc",
    },
  });
};

export const createCompany = async (data: Prisma.CompanyCreateInput) => {
  return prisma.company.create({
    data: {
      ...data,
      processTypes: {
        create: defaultPieceProcessTypes,
      },
    },
  });
};

export const getCompanyById = async (id: string) => {
  return prisma.company.findUnique({
    where: {
      id,
    },
  });
};

export const updateCompany = async (
  id: string,
  data: Prisma.CompanyUpdateInput,
) => {
  return prisma.company.update({
    where: {
      id,
    },
    data,
  });
};
