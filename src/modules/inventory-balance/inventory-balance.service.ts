import { stockView } from "../inventory-transaction/inventory-transaction.service.js";
import { Prisma, type InventoryBalance } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";

const offcutSummary = Prisma.sql`count(*) FILTER(WHERE type='OFFCUT' AND status='AVAILABLE')::int reusable,
       count(*) FILTER(WHERE type='OFFCUT' AND status IN ('RESERVED','IN_PRODUCTION'))::int held,
       coalesce(sum(width::numeric*height::numeric) FILTER(WHERE type='OFFCUT' AND status='AVAILABLE'),0)/1000000 area`;

export const getInventoryAnalytics = async (companyId: string) => {
  const where = { warehouse: { companyId } };
  const rows = await prisma.inventoryBalance.findMany({
    where,
    include: {
      hardware: { select: { unit: true } },
      material: { select: { unit: true } },
    },
  });
  const [offcuts] = await prisma.$queryRaw<
    { reusable: number; held: number; area: Prisma.Decimal }[]
  >`SELECT ${offcutSummary} FROM "Sheet" WHERE "companyId"=${companyId}
     AND type='OFFCUT' AND status IN ('AVAILABLE','RESERVED','IN_PRODUCTION')`;
  const byUnit: Record<
    string,
    {
      onHand: Prisma.Decimal;
      reserved: Prisma.Decimal;
      available: Prisma.Decimal;
    }
  > = {};
  for (const row of rows) {
    const unit = row.hardware?.unit ?? row.material!.unit;
    const total = (byUnit[unit] ??= {
      onHand: new Prisma.Decimal(0),
      reserved: new Prisma.Decimal(0),
      available: new Prisma.Decimal(0),
    });
    total.onHand = total.onHand.plus(row.onHand);
    total.reserved = total.reserved.plus(row.reserved);
    total.available = total.onHand.minus(total.reserved);
  }
  // Legacy numeric summary represents full sheets only. Other units stay separate.
  const materialCount = rows.filter((r) => r.materialId).length;
  return {
    total: rows.length,
    materialCount,
    hardwareCount: rows.length - materialCount,
    byUnit,
    offcutCount: offcuts.reusable,
    reservedOffcutCount: offcuts.held,
    offcutAreaSqm: offcuts.area,
    ...(byUnit.SHEET ?? { onHand: 0, reserved: 0, available: 0 }),
  };
};

export const getInventoryBalances = async (
  page: number,
  limit: number,
  companyId: string,
) => {
  const skip = (page - 1) * limit;
  const where = { warehouse: { companyId } };

  const [balances, total] = await Promise.all([
    prisma.inventoryBalance.findMany({
      where,
      skip,
      take: limit,

      orderBy: {
        id: "desc",
      },

      include: {
        warehouse: {
          select: {
            id: true,
            name: true,

            factory: {
              select: {
                id: true,
                name: true,
                code: true,
              },
            },
          },
        },

        material: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
            unit: true,
          },
        },

        hardware: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
            unit: true,
          },
        },
      },
    }),

    prisma.inventoryBalance.count({ where }),
  ]);

  const data = await withSheets(balances);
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
export const getInventoryBalanceById = async (
  id: string,
  companyId: string,
) => {
  const balance = await prisma.inventoryBalance.findFirst({
    where: { id, warehouse: { companyId } },

    include: {
      warehouse: { include: { factory: true } },
      material: true,
      hardware: true,
    },
  });

  if (!balance) {
    return null;
  }

  return (await withSheets([balance]))[0];
};

async function withSheets<T extends InventoryBalance>(balances: T[]) {
  const pairs = balances.flatMap((b) =>
    b.materialId
      ? [{ materialId: b.materialId, warehouseId: b.warehouseId }]
      : [],
  );
  const groups = new Map<
    string,
    {
      fullSheetCount: number;
      offcutCount: number;
      reservedOffcutCount: number;
      offcutAreaSqm: Prisma.Decimal;
    }
  >();
  if (pairs.length) {
    const rows = await prisma.$queryRaw<
      { key: string; full: number; reusable: number; held: number; area: Prisma.Decimal }[]
    >`
      SELECT "materialId"||':'||"warehouseId" key,
       count(*) FILTER(WHERE type='FULL')::int full,
       ${offcutSummary}
      FROM "Sheet" WHERE status IN ('AVAILABLE','RESERVED','IN_PRODUCTION') AND ("materialId","warehouseId") IN
        (${Prisma.join(pairs.map((p) => Prisma.sql`(${p.materialId},${p.warehouseId})`))})
      GROUP BY "materialId","warehouseId"`;
    for (const r of rows)
      groups.set(r.key, {
        fullSheetCount: r.full,
        offcutCount: r.reusable,
        reservedOffcutCount: r.held,
        offcutAreaSqm: r.area,
      });
  }
  return balances.map((b) => ({
    ...b,
    ...stockView(b),
    ...(groups.get(b.materialId + ":" + b.warehouseId) ?? {
      fullSheetCount: 0,
      offcutCount: 0,
      reservedOffcutCount: 0,
      offcutAreaSqm: 0,
    }),
  }));
}
