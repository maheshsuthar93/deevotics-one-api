import { classifyArea } from "../sheet/sheet.service.js";
import { prisma } from "../../config/prisma.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";

/**
 * Get optimizations for an order.
 */
export const getOptimizationsByOrderId = async (
  orderId: string,
  page: number = 1,
  limit: number = 20,
) => {
  const skip = (page - 1) * limit;

  const [optimizations, total] = await Promise.all([
    prisma.optimization.findMany({
      where: {
        orderId,
      },
      skip,
      take: limit,
      orderBy: {
        createdAt: "desc",
      },
      select: {
        id: true,
        optimizationNo: true,
        status: true,
        kerf: true,
        createdAt: true,
        updatedAt: true,

        materialGroups: {
          select: {
            _count: {
              select: {
                pieces: true,
                layouts: true,
              },
            },
          },
        },
      },
    }),

    prisma.optimization.count({
      where: {
        orderId,
      },
    }),
  ]);

  const data = optimizations.map((optimization) => {
    const materialGroupCount = optimization.materialGroups.length;

    const pieceCount = optimization.materialGroups.reduce(
      (total, group) => total + group._count.pieces,
      0,
    );

    const layoutCount = optimization.materialGroups.reduce(
      (total, group) => total + group._count.layouts,
      0,
    );

    return {
      id: optimization.id,
      optimizationNo: optimization.optimizationNo,
      status: optimization.status,
      kerf: optimization.kerf,
      createdAt: optimization.createdAt,
      updatedAt: optimization.updatedAt,
      materialGroupCount,
      pieceCount,
      layoutCount,
    };
  });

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

/**
 * Create a new optimization for an order.
 *
 * Only pieces that are not already part of an optimization
 * are included.
 *
 * This method does NOT run the optimizer and does NOT reserve
 * physical sheets.
 */
export const createOptimization = async (
  orderId: string,
  companyId: string,
) => {
  return prisma.$transaction(async (tx) => {
    // ---------------------------------------------------------
    // 1. Validate order
    // ---------------------------------------------------------

    const order = await tx.order.findUnique({
      where: { companyId, id: orderId },
      select: {
        id: true,
        orderNumber: true,
        companyId: true,
        factory: {
          select: { kerf: true },
        },
      },
    });

    if (!order) {
      throw new Error("ORDER_NOT_FOUND");
    }

    // ---------------------------------------------------------
    // 2. Find pieces which are not already optimized
    // ---------------------------------------------------------

    const pieces = await tx.piece.findMany({
      where: {
        part: {
          orderItem: {
            orderId,
          },
        },

        optimizationPieces: {
          none: {},
        },
      },

      select: {
        id: true,

        part: {
          select: {
            id: true,
            materialId: true,
            thickness: true,
            material: { select: { companyId: true, thickness: true } },
          },
        },
      },
    });

    if (
      pieces.some(
        ({ part }) =>
          part.material.companyId !== companyId ||
          !part.material.thickness ||
          part.thickness !== part.material.thickness,
      )
    )
      throw new Error("Invalid material or part thickness");
    if (pieces.length === 0) {
      throw new Error("NO_PIECES_AVAILABLE_FOR_OPTIMIZATION");
    }

    // ---------------------------------------------------------
    // 3. Group pieces by material
    // ---------------------------------------------------------

    const piecesByMaterial = new Map<string, string[]>();

    for (const piece of pieces) {
      const materialId = piece.part.materialId;

      if (!materialId) {
        continue;
      }

      const materialPieces = piecesByMaterial.get(materialId) ?? [];

      materialPieces.push(piece.id);

      piecesByMaterial.set(materialId, materialPieces);
    }

    if (piecesByMaterial.size === 0) {
      throw new Error("NO_PIECES_WITH_VALID_MATERIAL");
    }

    // ---------------------------------------------------------
    // 4. Generate optimization number
    // ---------------------------------------------------------

    const optimizationSequence = await nextCompanyCodeSequence(
      tx,
      order.companyId,
      "optimizationNo",
    );
    const optimizationNo = `OPT-${String(optimizationSequence).padStart(4, "0")}`;

    // ---------------------------------------------------------
    // 5. Create optimization
    // ---------------------------------------------------------

    const optimization = await tx.optimization.create({
      data: {
        orderId,
        companyId: order.companyId,
        optimizationNo,
        status: "DRAFT",
        kerf: order.factory.kerf,
      },
    });

    // ---------------------------------------------------------
    // 6. Create material groups + optimization pieces
    // ---------------------------------------------------------

    for (const [materialId, pieceIds] of piecesByMaterial) {
      await tx.optimizationMaterialGroup.create({
        data: {
          optimizationId: optimization.id,
          materialId,

          pieces: {
            create: pieceIds.map((pieceId) => ({
              pieceId,
            })),
          },
        },
      });
    }

    // ---------------------------------------------------------
    // 7. Return created optimization
    // ---------------------------------------------------------

    return tx.optimization.findUniqueOrThrow({
      where: {
        id: optimization.id,
      },

      select: {
        id: true,
        optimizationNo: true,
        orderId: true,
        status: true,
        kerf: true,
        createdAt: true,
        updatedAt: true,

        order: {
          select: {
            id: true,
            orderNumber: true,
          },
        },

        materialGroups: {
          orderBy: {
            createdAt: "asc",
          },

          select: {
            id: true,
            status: true,
            createdAt: true,

            material: {
              select: {
                id: true,
                name: true,
                code: true,
                type: true,
                thickness: true,
                unit: true,
              },
            },

            _count: {
              select: {
                pieces: true,
              },
            },
          },
        },
      },
    });
  });
};

/**
 * Get a single optimization with its material-group summary.
 */
export const getOptimizationById = async (optimizationId: string) => {
  return prisma.optimization.findUnique({
    where: {
      id: optimizationId,
    },

    select: {
      id: true,
      optimizationNo: true,
      orderId: true,
      status: true,
      kerf: true,
      createdAt: true,
      updatedAt: true,

      order: {
        select: {
          id: true,
          orderNumber: true,
        },
      },

      materialGroups: {
        orderBy: {
          createdAt: "asc",
        },

        select: {
          id: true,
          status: true,
          createdAt: true,
          updatedAt: true,

          material: {
            select: {
              id: true,
              name: true,
              code: true,
              type: true,
              thickness: true,
              unit: true,
            },
          },

          _count: {
            select: {
              pieces: true,
              layouts: true,
            },
          },
        },
      },
    },
  });
};

/**
 * Get material groups belonging to an optimization.
 */
export const getMaterialGroupsByOptimizationId = async (
  optimizationId: string,
  page: number = 1,
  limit: number = 20,
) => {
  const skip = (page - 1) * limit;

  const [materialGroups, total] = await Promise.all([
    prisma.optimizationMaterialGroup.findMany({
      where: {
        optimizationId,
      },

      skip,
      take: limit,

      orderBy: {
        createdAt: "asc",
      },

      select: {
        id: true,
        status: true,
        createdAt: true,
        updatedAt: true,

        material: {
          select: {
            id: true,
            name: true,
            code: true,
            type: true,
            thickness: true,
            unit: true,
          },
        },

        _count: {
          select: {
            pieces: true,
            layouts: true,
          },
        },
      },
    }),

    prisma.optimizationMaterialGroup.count({
      where: {
        optimizationId,
      },
    }),
  ]);

  return {
    data: materialGroups.map((group) => ({
      id: group.id,
      status: group.status,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt,

      material: group.material,

      pieceCount: group._count.pieces,
      layoutCount: group._count.layouts,
    })),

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

type RemainingAreaClassification = "OFFCUT" | "SCRAP";

export const classifyRemainingArea = (
  id: string,
  status: RemainingAreaClassification,
  companyId: string,
) => prisma.$transaction((tx) => classifyArea(tx, id, status, companyId));
export const getPendingRemainingAreaCount = async (
  optimizationSheetId: string,
) => {
  return prisma.optimizationRemainingArea.count({
    where: {
      optimizationSheetId,
      status: "PENDING",
    },
  });
};
