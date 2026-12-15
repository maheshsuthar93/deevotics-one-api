import { changeSheet } from "../sheet/sheet.service.js";
import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/browser.js";
import { isOrientationCompatible } from "../../utils/optimization/grain.util.js";

async function lockGroup(tx: Prisma.TransactionClient, layoutId: string) {
  await tx.$executeRaw`SELECT g.id FROM "OptimizationMaterialGroup" g JOIN "OptimizationLayout" l ON g.id=l."materialGroupId" WHERE l.id=${layoutId} FOR UPDATE OF g`;
}
export const getOptimizationLayoutById = async (layoutId: string) => {
  const layout = await prisma.optimizationLayout.findUnique({
    where: {
      id: layoutId,
    },
    include: {
      materialGroup: {
        include: {
          material: true,
          optimization: {
            select: {
              id: true,
              optimizationNo: true,
              orderId: true,
              status: true,
            },
          },
        },
      },
      sheets: {
        orderBy: {
          sheetNo: "asc",
        },
        include: {
          sheet: true,
          remainingAreas: {
            orderBy: {
              createdAt: "asc",
            },
          },
          layoutItems: {
            include: {
              optimizationPiece: {
                include: {
                  piece: {
                    include: {
                      part: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!layout) {
    throw new Error(`Optimization layout not found: ${layoutId}`);
  }

  return layout;
};

/**
 * Select an optimization layout and atomically allocate/reserve
 * the physical inventory required by that layout.
 *
 * V1 flow:
 *
 * GENERATED
 *     ↓
 * Release old selected layout reservations if necessary
 *     ↓
 * Allocate physical sheets
 *     ↓
 * Reserve physical sheets
 *     ↓
 * Assign OptimizationSheet.sheetId
 *     ↓
 * SELECTED
 *
 * If anything fails, the entire transaction rolls back.
 */
export const selectOptimizationLayout = async (layoutId: string) => {
  return prisma.$transaction(
    async (tx) => {
      await lockGroup(tx, layoutId);
      /**
       * Load requested layout.
       */
      const layout = await tx.optimizationLayout.findUnique({
        where: {
          id: layoutId,
        },

        include: {
          materialGroup: {
            include: {
              material: true,

              optimization: { include: { order: true } },
            },
          },

          sheets: {
            orderBy: {
              sheetNo: "asc",
            },
            include: {
              layoutItems: {
                include: {
                  optimizationPiece: {
                    include: {
                      piece: {
                        select: {
                          part: {
                            select: {
                              thickness: true,
                              materialId: true,
                              grain: true,
                              grainDirection: true,
                              rotatable: true,
                            },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      if (!layout) {
        throw new Error("Optimization layout not found");
      }

      /**
       * Only GENERATED layouts can be selected.
       */
      if (layout.status !== "GENERATED") {
        throw new Error(
          `Optimization layout cannot be selected in ${layout.status} status`,
        );
      }

      /**
       * Layout must contain sheets.
       */
      if (layout.sheets.length === 0) {
        throw new Error("Optimization layout contains no sheets");
      }

      if (
        layout.materialGroup.optimization.status === "CANCELLED" ||
        layout.materialGroup.material.companyId !==
          layout.materialGroup.optimization.companyId
      )
        throw new Error("Invalid optimization or company");
      if (
        await tx.optimizationLayout.count({
          where: {
            materialGroupId: layout.materialGroupId,
            status: { in: ["IN_PRODUCTION", "COMPLETED"] },
          },
        })
      )
        throw new Error("Production already started for this material group");
      const materialThickness = layout.materialGroup.material.thickness;
      if (materialThickness === null) {
        throw new Error(
          "Material thickness is required to allocate physical sheets",
        );
      }

      /**
       * Make sure this layout hasn't already been allocated.
       */
      if (
        layout.sheets.some((s) =>
          s.layoutItems.some((i) => {
            const part = i.optimizationPiece.piece.part;
            return (
              part.thickness !== materialThickness ||
              part.materialId !== layout.materialGroup.materialId
            );
          }),
        )
      )
        throw new Error(
          "Part material or thickness changed after optimization",
        );
      const alreadyAllocated = layout.sheets.some(
        (sheet) => sheet.sheetId !== null,
      );

      if (alreadyAllocated) {
        throw new Error(
          "One or more optimization sheets are already allocated",
        );
      }

      /**
       * Find any currently selected layout
       * in the same material group.
       */
      const previousSelectedLayout = await tx.optimizationLayout.findFirst({
        where: {
          materialGroupId: layout.materialGroupId,

          status: "SELECTED",

          id: {
            not: layoutId,
          },
        },

        include: {
          sheets: {
            include: {
              sheet: true,
            },

            orderBy: {
              sheetNo: "asc",
            },
          },
        },
      });

      /**
       * Release reservations from the previous
       * selected layout.
       *
       * This is still inside the same transaction.
       *
       * If allocation of the new layout fails,
       * everything rolls back and the old layout
       * remains selected.
       */
      if (previousSelectedLayout) {
        await releaseLayoutReservations(tx, previousSelectedLayout);

        await tx.optimizationLayout.update({
          where: {
            id: previousSelectedLayout.id,
          },

          data: {
            status: "CANCELLED",
          },
        });
      }

      /**
       * Physical sheets allocated during this operation.
       *
       * Prevents assigning the same physical sheet
       * to multiple OptimizationSheets.
       */
      const allocatedPhysicalSheetIds = new Set<string>();

      /**
       * Allocate every virtual sheet.
       */
      for (const optimizationSheet of layout.sheets) {
        const physicalSheet = await findMatchingPhysicalSheet(
          tx,

          {
            width: optimizationSheet.width,
            height: optimizationSheet.height,
            thickness: materialThickness,
            grainDirection: optimizationSheet.grainDirection,
            placements: optimizationSheet.layoutItems.map((item) => ({
              rotated: item.rotated,
              grain: item.optimizationPiece.piece.part.grain,
              grainDirection: item.optimizationPiece.piece.part.grainDirection,
              rotatable: item.optimizationPiece.piece.part.rotatable,
            })),
          },

          layout.materialGroup.materialId,

          layout.materialGroup.material.companyId,

          layout.materialGroup.optimization.order.factoryId,
          allocatedPhysicalSheetIds,
        );

        if (!physicalSheet) {
          throw new Error(
            `Physical inventory is no longer available for optimization sheet ${optimizationSheet.sheetNo} (${optimizationSheet.width}x${optimizationSheet.height})`,
          );
        }

        /**
         * Reserve the physical sheet.
         */
        await changeSheet(
          tx,
          physicalSheet.id,
          physicalSheet.companyId,
          "RESERVE",
          {},
          layoutId,
        );

        /**
         * Prevent duplicate allocation within
         * this layout.
         */
        allocatedPhysicalSheetIds.add(physicalSheet.id);

        /**
         * Connect virtual OptimizationSheet
         * to physical Sheet.
         */
        await tx.optimizationSheet.update({
          where: {
            id: optimizationSheet.id,
          },

          data: {
            sheetId: physicalSheet.id,
          },
        });
      }

      /**
       * Finally mark requested layout as SELECTED.
       */
      const selectedLayout = await tx.optimizationLayout.update({
        where: {
          id: layoutId,
        },

        data: {
          status: "SELECTED",
        },

        include: {
          materialGroup: {
            include: {
              material: true,

              optimization: true,
            },
          },

          sheets: {
            orderBy: {
              sheetNo: "asc",
            },

            include: {
              sheet: true,

              remainingAreas: {
                orderBy: {
                  createdAt: "asc",
                },
              },

              layoutItems: {
                include: {
                  optimizationPiece: {
                    include: {
                      piece: {
                        include: {
                          part: true,
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });

      return selectedLayout;
    },
    {
      timeout: 15000,

      /**
       * Important for concurrent layout selection.
       *
       * PostgreSQL can detect conflicting transactions
       * and roll one back instead of allowing inconsistent
       * inventory state.
       */
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};
/**
 * Find an available physical sheet that can be allocated
 * to a virtual OptimizationSheet.
 *
 * Allocation happens only when the layout is selected.
 *
 * V1 rules:
 * - Same material
 * - Same thickness
 * - Same physical dimensions
 * - Width/height rotation is allowed
 * - AVAILABLE only
 * - Prefer OFFCUT
 * - Prefer older stock
 */
const findMatchingPhysicalSheet = async (
  tx: Prisma.TransactionClient,
  optimizationSheet: {
    width: number;
    height: number;
    grainDirection: string;
    thickness: number;
    placements: Array<{
      rotated: boolean;
      grain: boolean;
      grainDirection: "NONE" | "LENGTH" | "WIDTH";
      rotatable: boolean;
    }>;
  },
  materialId: string,
  companyId: string,
  factoryId: string,
  usedSheetIds: Set<string>,
) => {
  const sheets = await tx.sheet.findMany({
    where: {
      companyId,
      materialId,

      status: "AVAILABLE",
      warehouse: {
        companyId,
        factoryId,
        status: "ACTIVE",
        factory: { companyId, isActive: true },
      },

      id: {
        notIn: Array.from(usedSheetIds),
      },
    },

    orderBy: [
      {
        type: "asc",
      },
      {
        createdAt: "asc",
      },
    ],
    include: {
      material: {
        select: { thickness: true },
      },
    },
  });

  const matchingSheets = sheets.filter((sheet) => {
    /**
     * Thickness must match exactly.
     */
    if (sheet.material.thickness !== optimizationSheet.thickness) {
      return false;
    }

    /**
     * Exact dimensions.
     *
     * Normal:
     * 2440 x 1220 == 2440 x 1220
     *
     * Rotated:
     * 2440 x 1220 == 1220 x 2440
     */
    const normalMatch =
      sheet.width === optimizationSheet.width &&
      sheet.height === optimizationSheet.height;

    const rotatedMatch =
      sheet.width === optimizationSheet.height &&
      sheet.height === optimizationSheet.width;

    if (!normalMatch && !rotatedMatch) return false;

    const sheetRotated = !normalMatch && rotatedMatch;
    const grain =
      sheetRotated && sheet.grainDirection !== "NONE"
        ? sheet.grainDirection === "WIDTH"
          ? "LENGTH"
          : "WIDTH"
        : sheet.grainDirection;
    if (grain !== optimizationSheet.grainDirection) return false;
    return optimizationSheet.placements.every((placement) =>
      isOrientationCompatible(
        placement,
        sheet.grainDirection,
        placement.rotated,
        sheetRotated,
      ),
    );
  });

  if (matchingSheets.length === 0) {
    return null;
  }

  /**
   * Prefer OFFCUT.
   */
  matchingSheets.sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === "OFFCUT" ? -1 : 1;
    }

    /**
     * Older stock first.
     */
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  return matchingSheets[0];
};
export const cancelOptimizationLayout = async (layoutId: string) => {
  return prisma.$transaction(
    async (tx) => {
      await lockGroup(tx, layoutId);
      const layout = await tx.optimizationLayout.findUnique({
        where: {
          id: layoutId,
        },

        include: {
          sheets: {
            include: {
              sheet: true,
            },

            orderBy: {
              sheetNo: "asc",
            },
          },
        },
      });

      if (!layout) {
        throw new Error("Optimization layout not found");
      }

      if (layout.status === "CANCELLED") {
        throw new Error("Optimization layout is already cancelled");
      }

      /**
       * Once production starts, inventory belongs
       * to the production lifecycle.
       */
      if (layout.status === "IN_PRODUCTION") {
        throw new Error(
          "Cannot cancel an optimization layout after production has started",
        );
      }

      if (layout.status === "COMPLETED") {
        throw new Error("Cannot cancel a completed optimization layout");
      }

      /**
       * Release physical reservations.
       */

      await releaseLayoutReservations(tx, layout);

      /**
       * Mark layout cancelled.
       */
      const cancelledLayout = await tx.optimizationLayout.update({
        where: {
          id: layoutId,
        },

        data: {
          status: "CANCELLED",
        },
      });

      return cancelledLayout;
    },
    {
      timeout: 15000,

      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};
/**
 * Start production for a selected optimization layout.
 *
 * Flow:
 *
 * SELECTED
 *     ↓
 * Validate all physical sheets
 *     ↓
 * RESERVED → IN_PRODUCTION
 *     ↓
 * OptimizationLayout → IN_PRODUCTION
 *
 * Inventory balance is NOT changed here.
 *
 * onHand     → unchanged
 * reserved   → unchanged
 *
 * Inventory is consumed only when the physical sheet
 * is completed/used.
 */
export const startOptimizationProduction = async (layoutId: string) => {
  return prisma.$transaction(
    async (tx) => {
      await lockGroup(tx, layoutId);
      /**
       * Load layout with its physical sheets.
       */
      const layout = await tx.optimizationLayout.findUnique({
        where: {
          id: layoutId,
        },

        include: {
          sheets: {
            orderBy: {
              sheetNo: "asc",
            },

            include: {
              sheet: true,
            },
          },
        },
      });

      if (!layout) {
        throw new Error("Optimization layout not found");
      }

      /**
       * Production can only start from SELECTED.
       */
      if (layout.status !== "SELECTED") {
        throw new Error(
          `Production cannot be started for an optimization layout in ${layout.status} status`,
        );
      }

      /**
       * Layout must contain sheets.
       */
      if (layout.sheets.length === 0) {
        throw new Error("Optimization layout contains no sheets");
      }

      /**
       * Every optimization sheet must be allocated
       * to a physical inventory sheet.
       */
      for (const optimizationSheet of layout.sheets) {
        if (!optimizationSheet.sheetId) {
          throw new Error(
            `Optimization sheet ${optimizationSheet.sheetNo} has no physical sheet allocated`,
          );
        }

        if (!optimizationSheet.sheet) {
          throw new Error(
            `Physical sheet ${optimizationSheet.sheetId} not found`,
          );
        }

        /**
         * Every allocated sheet must still be RESERVED.
         */
        if (optimizationSheet.sheet.status !== "RESERVED") {
          throw new Error(
            `Physical sheet ${optimizationSheet.sheet.id} cannot start production because its status is ${optimizationSheet.sheet.status}`,
          );
        }
      }

      /**
       * Move every physical sheet:
       *
       * RESERVED → IN_PRODUCTION
       */
      for (const optimizationSheet of layout.sheets) {
        if (!optimizationSheet.sheet) {
          throw new Error(
            `Physical sheet ${optimizationSheet.sheetId} not found`,
          );
        }

        await changeSheet(
          tx,
          optimizationSheet.sheet.id,
          optimizationSheet.sheet.companyId,
          "START",
          {},
          layoutId,
        );
      }
      const productionLayout = await tx.optimizationLayout.update({
        where: {
          id: layoutId,
        },

        data: {
          status: "IN_PRODUCTION",
        },

        include: {
          materialGroup: {
            include: {
              material: true,
              optimization: true,
            },
          },

          sheets: {
            orderBy: {
              sheetNo: "asc",
            },

            include: {
              sheet: true,
            },
          },
        },
      });

      return productionLayout;
    },

    {
      timeout: 15000,

      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};
const releaseLayoutReservations = async (
  tx: Prisma.TransactionClient,
  layout: {
    id: string;
    sheets: Array<{
      id: string;
      sheetId: string | null;
      sheet: {
        id: string;
        companyId: string;
        materialId: string;
        warehouseId: string;
        status: string;
      } | null;
    }>;
  },
) => {
  for (const optimizationSheet of layout.sheets) {
    /**
     * Nothing to release.
     */
    if (!optimizationSheet.sheetId) {
      continue;
    }

    const physicalSheet = optimizationSheet.sheet;

    if (!physicalSheet) {
      throw new Error(`Physical sheet ${optimizationSheet.sheetId} not found`);
    }

    /**
     * A selected layout should only have RESERVED sheets.
     */
    if (physicalSheet.status !== "RESERVED") {
      throw new Error(
        `Cannot release sheet ${physicalSheet.id} because its status is ${physicalSheet.status}`,
      );
    }

    /**
     * Release physical inventory.
     */
    await changeSheet(
      tx,
      physicalSheet.id,
      physicalSheet.companyId,
      "RELEASE",
      {},
      layout.id,
    );
  }
};

export const completeOptimizationProduction = async (layoutId: string) => {
  return prisma.$transaction(
    async (tx) => {
      await lockGroup(tx, layoutId);
      /**
       * Load layout and physical sheets.
       */
      const layout = await tx.optimizationLayout.findUnique({
        where: {
          id: layoutId,
        },

        include: {
          materialGroup: {
            include: {
              material: true,
              optimization: true,
            },
          },

          sheets: {
            orderBy: {
              sheetNo: "asc",
            },

            include: {
              sheet: true,
            },
          },
        },
      });

      if (!layout) {
        throw new Error("Optimization layout not found");
      }

      /**
       * Production can only be completed from
       * IN_PRODUCTION.
       */
      if (layout.status !== "IN_PRODUCTION") {
        throw new Error(
          `Production cannot be completed for an optimization layout in ${layout.status} status`,
        );
      }

      /**
       * Layout must contain sheets.
       */
      if (layout.sheets.length === 0) {
        throw new Error("Optimization layout contains no sheets");
      }

      /**
       * Validate every optimization sheet first.
       *
       * We intentionally validate EVERYTHING before
       * changing anything.
       */
      const physicalSheetIds = new Set<string>();

      for (const optimizationSheet of layout.sheets) {
        /**
         * All remaining areas must be classified.
         */
        const pendingCount = await tx.optimizationRemainingArea.count({
          where: {
            optimizationSheetId: optimizationSheet.id,
            status: "PENDING",
          },
        });

        if (pendingCount > 0) {
          throw new Error(
            `PENDING_REMAINING_AREAS: Sheet ${optimizationSheet.sheetNo} has ${pendingCount} unclassified remaining area(s).`,
          );
        }

        /**
         * Every optimization sheet must have a
         * physical inventory sheet.
         */
        if (!optimizationSheet.sheetId) {
          throw new Error(
            `Optimization sheet ${optimizationSheet.sheetNo} has no physical sheet allocated`,
          );
        }

        /**
         * Physical sheet must exist.
         */
        if (!optimizationSheet.sheet) {
          throw new Error(
            `Physical sheet ${optimizationSheet.sheetId} not found`,
          );
        }

        /**
         * Same physical sheet must not appear twice
         * in the layout.
         */
        if (physicalSheetIds.has(optimizationSheet.sheet.id)) {
          throw new Error(
            `Physical sheet ${optimizationSheet.sheet.id} is allocated more than once in this layout`,
          );
        }

        physicalSheetIds.add(optimizationSheet.sheet.id);

        /**
         * Only IN_PRODUCTION sheets can be consumed.
         */
        if (optimizationSheet.sheet.status !== "IN_PRODUCTION") {
          throw new Error(
            `Physical sheet ${optimizationSheet.sheet.id} cannot be completed because its status is ${optimizationSheet.sheet.status}`,
          );
        }
      }

      for (const { sheet } of layout.sheets) {
        await changeSheet(
          tx,
          sheet!.id,
          sheet!.companyId,
          "PRODUCTION_OUT",
          {},
          layoutId,
        );
      }
      const completedLayout = await tx.optimizationLayout.update({
        where: {
          id: layoutId,
        },

        data: {
          status: "COMPLETED",
        },

        include: {
          materialGroup: {
            include: {
              material: true,
              optimization: true,
            },
          },

          sheets: {
            orderBy: {
              sheetNo: "asc",
            },

            include: {
              sheet: true,
            },
          },
        },
      });

      return completedLayout;
    },

    {
      timeout: 15000,

      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};
