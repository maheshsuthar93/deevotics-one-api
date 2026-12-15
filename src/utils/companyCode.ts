import type { Prisma } from "../generated/client.js";

export const nextCompanyCodeSequence = async (
  tx: Prisma.TransactionClient,
  companyId: string,
  codeType: string,
  incrementBy = 1,
): Promise<number> => {
  if (!Number.isInteger(incrementBy) || incrementBy <= 0) {
    throw new Error("Company code sequence increment must be a positive integer");
  }

  const counter = await tx.companyCodeCounter.upsert({
    where: {
      companyId_codeType: { companyId, codeType },
    },
    create: {
      companyId,
      codeType,
      value: incrementBy,
    },
    update: {
      value: { increment: incrementBy },
    },
    select: { value: true },
  });

  return counter.value;
};
