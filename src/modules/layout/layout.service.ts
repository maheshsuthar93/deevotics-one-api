import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/browser.js";
import { createOptimization } from "../optimization/optimization.service.js";
import { runOptimizationMaterialGroup } from "../optimization-material-group/optimization-material-group.service.js";

export const getLayout = async () =>
  prisma.optimizationLayout.findMany({
    include: {
      materialGroup: { include: { material: true } },
      sheets: true,
    },
    orderBy: { createdAt: "desc" },
  });

export const createLayout = async (
  data: Prisma.OptimizationLayoutUncheckedCreateInput,
) => prisma.optimizationLayout.create({ data });

export const getLayoutById = async (id: string) =>
  prisma.optimizationLayout.findUnique({ where: { id } });

export const updateLayout = async (
  id: string,
  data: Prisma.OptimizationLayoutUpdateInput,
) => prisma.optimizationLayout.update({ where: { id }, data });

export const deleteLayout = async (id: string) => {
  const existingLayout = await prisma.optimizationLayout.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!existingLayout) return null;
  return prisma.optimizationLayout.delete({ where: { id } });
};

export const generateLayout = async (orderId: string, companyId: string) => {
  const optimization = await createOptimization(orderId, companyId);
  const groups = await prisma.optimizationMaterialGroup.findMany({
    where: { optimizationId: optimization.id },
    select: { id: true },
  });

  const materialGroups = [];
  for (const group of groups) {
    materialGroups.push(await runOptimizationMaterialGroup(group.id));
  }
  return { ...optimization, materialGroups };
};
