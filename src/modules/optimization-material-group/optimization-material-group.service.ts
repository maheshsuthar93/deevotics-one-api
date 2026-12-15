import { prisma } from "../../config/prisma.js";
import { calculateRemainingAreas } from "../../utils/optimization/remaining-area.util.js";
import {
  OptimizationMaterialGroupStatus,
  OptimizationStatus,
  SheetType,
} from "../../generated/browser.js";
import type { Prisma } from "../../generated/client.js";
import { isOrientationCompatible } from "../../utils/optimization/grain.util.js";

type TransactionClient = Prisma.TransactionClient;

const lockOptimizationStatus = async (
  tx: TransactionClient,
  optimizationId: string,
) => {
  await tx.$queryRaw`
    SELECT "id"
    FROM "Optimization"
    WHERE "id" = ${optimizationId}
    FOR UPDATE
  `;
};

/**
 * Keep the parent optimization status aligned with its material groups.
 * Layout production has its own lifecycle and does not affect this status.
 */
const syncOptimizationStatus = async (
  tx: TransactionClient,
  optimizationId: string,
) => {
  const optimization = await tx.optimization.findUnique({
    where: { id: optimizationId },
    select: { status: true },
  });

  if (!optimization || optimization.status === OptimizationStatus.CANCELLED) {
    return;
  }

  const groups = await tx.optimizationMaterialGroup.findMany({
    where: { optimizationId },
    select: { status: true },
  });

  if (groups.length === 0) return;

  const nextStatus = groups.every(
    (group) => group.status === OptimizationMaterialGroupStatus.COMPLETED,
  )
    ? OptimizationStatus.COMPLETED
    : groups.every(
          (group) => group.status === OptimizationMaterialGroupStatus.READY,
        )
      ? OptimizationStatus.DRAFT
      : OptimizationStatus.IN_PROGRESS;

  if (nextStatus !== optimization.status) {
    await tx.optimization.update({
      where: { id: optimizationId },
      data: { status: nextStatus },
    });
  }
};

type AvailableSheet = {
  id: string;

  width: number;
  height: number;

  type: "FULL" | "OFFCUT";

  grainDirection: "NONE" | "LENGTH" | "WIDTH";

  createdAt: Date;
};

type OptimizationPieceWithPiece = {
  id: string;

  piece: {
    id: string;
    pieceCode: string;

    width: number;
    height: number;
    thickness: number;

    part: {
      grain: boolean;
      grainDirection: "NONE" | "LENGTH" | "WIDTH";
      rotatable: boolean;
    };
  };
};

type PlacementItem = {
  optimizationPieceId: string;

  x: number;
  y: number;

  width: number;
  height: number;

  rotated: boolean;
};

type PlannedSheet = {
  sheetNo: number;

  width: number;
  height: number;

  type: SheetType;

  grainDirection: "NONE" | "LENGTH" | "WIDTH";

  items: PlacementItem[];
};

type Orientation = {
  width: number;
  height: number;
  rotated: boolean;
};

type Cursor = {
  x: number;
  y: number;
  rowHeight: number;
};
const getPieceArea = (piece: { width: number; height: number }) =>
  piece.width * piece.height;

/**
 * Returns whether a piece can fit on a sheet.
 */
const canPieceFitSheet = (
  piece: {
    width: number;
    height: number;
    part: {
      grain: boolean;
      grainDirection: "NONE" | "LENGTH" | "WIDTH";
      rotatable: boolean;
    };
  },
  sheet: {
    width: number;
    height: number;
    grainDirection: "NONE" | "LENGTH" | "WIDTH";
  },
) => {
  const normalFits = piece.width <= sheet.width && piece.height <= sheet.height;

  const rotatedFits =
    piece.part.rotatable &&
    piece.height <= sheet.width &&
    piece.width <= sheet.height;

  return (
    (normalFits &&
      isOrientationCompatible(piece.part, sheet.grainDirection, false)) ||
    (rotatedFits &&
      isOrientationCompatible(piece.part, sheet.grainDirection, true))
  );
};

/**
 * Returns the best orientation for the current available space.
 *
 * We prefer:
 * 1. Normal orientation.
 * 2. Rotated orientation when normal doesn't fit.
 */
const getOrientation = (
  piece: {
    width: number;
    height: number;
    part: {
      grain: boolean;
      grainDirection: "NONE" | "LENGTH" | "WIDTH";
      rotatable: boolean;
    };
  },
  availableWidth: number,
  availableHeight: number,
  sheetGrainDirection: "NONE" | "LENGTH" | "WIDTH",
): Orientation | null => {
  if (
    piece.width <= availableWidth &&
    piece.height <= availableHeight &&
    isOrientationCompatible(piece.part, sheetGrainDirection, false)
  ) {
    return {
      width: piece.width,
      height: piece.height,
      rotated: false,
    };
  }

  if (
    piece.part.rotatable &&
    piece.height <= availableWidth &&
    piece.width <= availableHeight &&
    isOrientationCompatible(piece.part, sheetGrainDirection, true)
  ) {
    return {
      width: piece.height,
      height: piece.width,
      rotated: true,
    };
  }

  return null;
};

/**
 * Select a physical sheet as a template for generating
 * a virtual optimization sheet.
 *
 * IMPORTANT:
 * The returned Sheet is used only as a template.
 * Its physical ID is NOT persisted into OptimizationSheet.
 */
const selectSheetTemplate = (
  piece: OptimizationPieceWithPiece["piece"],
  sheets: AvailableSheet[],
  usedSheetIds: Set<string>,
): AvailableSheet | null => {
  const candidates = sheets.filter(
    (sheet) => !usedSheetIds.has(sheet.id) && canPieceFitSheet(piece, sheet),
  );

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    /**
     * Prefer OFFCUT over FULL.
     */
    if (a.type !== b.type) {
      return a.type === "OFFCUT" ? -1 : 1;
    }

    /**
     * Prefer smaller usable area.
     *
     * This helps reduce waste.
     */
    const areaA = a.width * a.height;
    const areaB = b.width * b.height;

    if (areaA !== areaB) {
      return areaA - areaB;
    }

    /**
     * Older inventory first.
     */
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  return candidates[0];
};

/**
 * Create a virtual optimization sheet.
 *
 * The template is used only to determine the dimensions/type
 * of the virtual sheet.
 *
 * IMPORTANT:
 * No physical Sheet ID is stored here.
 * Physical inventory is allocated only when the layout is selected.
 */
const createPlannedSheet = (
  sheetNo: number,
  template: AvailableSheet,
): PlannedSheet => {
  return {
    sheetNo,

    width: template.width,
    height: template.height,

    type: template.type,

    grainDirection: template.grainDirection,

    items: [],
  };
};

/**
 * Try placing a piece in the current row.
 */
const tryPlaceInCurrentRow = (
  plannedSheet: PlannedSheet,
  piece: OptimizationPieceWithPiece["piece"],
  cursor: Cursor,
  kerf: number,
): Orientation | null => {
  // cursor.x already includes the kerf gap after the previous piece.
  const availableWidth = plannedSheet.width - cursor.x;

  const availableHeight = plannedSheet.height - cursor.y;

  return getOrientation(
    piece,
    availableWidth,
    availableHeight,
    plannedSheet.grainDirection,
  );
};

/**
 * Move to the next row.
 */
const moveToNextRow = (
  plannedSheet: PlannedSheet,
  cursor: Cursor,
  kerf: number,
): boolean => {
  if (cursor.rowHeight <= 0) {
    return false;
  }

  const nextY = cursor.y + cursor.rowHeight + kerf;

  if (nextY >= plannedSheet.height) {
    return false;
  }

  cursor.x = 0;
  cursor.y = nextY;
  cursor.rowHeight = 0;

  return true;
};

/**
 * Place one piece on a virtual sheet.
 */
const placePiece = (
  plannedSheet: PlannedSheet,
  optimizationPiece: OptimizationPieceWithPiece,
  cursor: Cursor,
  kerf: number,
): boolean => {
  const piece = optimizationPiece.piece;

  let orientation = tryPlaceInCurrentRow(plannedSheet, piece, cursor, kerf);

  /**
   * If it doesn't fit in the current row,
   * move to the next row and try again.
   */
  if (!orientation) {
    const moved = moveToNextRow(plannedSheet, cursor, kerf);

    if (!moved) {
      return false;
    }

    orientation = getOrientation(
      piece,
      plannedSheet.width,
      plannedSheet.height - cursor.y,
      plannedSheet.grainDirection,
    );
  }

  if (!orientation) {
    return false;
  }

  plannedSheet.items.push({
    optimizationPieceId: optimizationPiece.id,

    x: cursor.x,
    y: cursor.y,

    width: orientation.width,
    height: orientation.height,

    rotated: orientation.rotated,
  });

  cursor.x += orientation.width + kerf;

  cursor.rowHeight = Math.max(cursor.rowHeight, orientation.height);

  return true;
};

/**
 * Generate virtual sheets and piece placements.
 *
 * Physical sheets are used only as templates/capacity.
 * No physical Sheet ID is persisted into the optimization.
 *
 * Physical inventory allocation happens later when the
 * user selects a layout.
 */
const generateLayout = (
  pieces: OptimizationPieceWithPiece[],
  availableSheets: AvailableSheet[],
  kerf: number,
): PlannedSheet[] => {
  const plannedSheets: PlannedSheet[] = [];

  /**
   * Keep track of physical sheets already used as templates.
   *
   * This prevents V1 from generating more virtual sheets
   * than currently available physical inventory.
   */
  const usedSheetIds = new Set<string>();

  let currentSheet: PlannedSheet | null = null;

  let cursor: Cursor = {
    x: 0,
    y: 0,
    rowHeight: 0,
  };

  for (const optimizationPiece of pieces) {
    const piece = optimizationPiece.piece;

    /**
     * First try to place the piece on the current
     * virtual sheet.
     */
    if (currentSheet) {
      const placed = placePiece(currentSheet, optimizationPiece, cursor, kerf);

      if (placed) {
        continue;
      }
    }

    /**
     * Current virtual sheet cannot accommodate the piece.
     *
     * Find another currently available physical sheet
     * that can act as the template for the next virtual sheet.
     */
    const template = selectSheetTemplate(piece, availableSheets, usedSheetIds);

    if (!template) {
      throw new Error(
        `Not enough available sheets to place piece ${piece.pieceCode} (${piece.width}x${piece.height})`,
      );
    }

    /**
     * Mark the physical sheet as consumed as a template.
     *
     * This does NOT reserve the physical sheet.
     *
     * Actual reservation happens when the user selects
     * the generated optimization layout.
     */
    usedSheetIds.add(template.id);

    /**
     * Create a virtual sheet.
     *
     * No physical sheetId is stored.
     */
    currentSheet = createPlannedSheet(plannedSheets.length + 1, template);

    plannedSheets.push(currentSheet);

    /**
     * Reset placement cursor for the new virtual sheet.
     */
    cursor = {
      x: 0,
      y: 0,
      rowHeight: 0,
    };

    /**
     * The selected template was already validated
     * by selectSheetTemplate().
     */
    const placed = placePiece(currentSheet, optimizationPiece, cursor, kerf);

    if (!placed) {
      throw new Error(
        `Piece ${piece.pieceCode} (${piece.width}x${piece.height}) cannot be placed on sheet ${currentSheet.sheetNo}`,
      );
    }
  }

  return plannedSheets;
};

/**
 * Calculate optimization statistics.
 */
const calculateMetrics = (
  plannedSheets: PlannedSheet[],
  pieces: OptimizationPieceWithPiece[],
) => {
  const totalSheetArea = plannedSheets.reduce(
    (total, sheet) => total + sheet.width * sheet.height,
    0,
  );

  const totalPieceArea = pieces.reduce(
    (total, optimizationPiece) => total + getPieceArea(optimizationPiece.piece),
    0,
  );

  const efficiencyPercent =
    totalSheetArea > 0 ? (totalPieceArea / totalSheetArea) * 100 : 0;

  const totalWasteArea = totalSheetArea - totalPieceArea;

  return {
    totalSheetArea,
    totalPieceArea,
    totalWasteArea,
    efficiencyPercent,
    sheetCount: plannedSheets.length,
  };
};

type LayoutQuality = {
  sheetCount: number;
  fullSheetCount: number;
  totalSheetArea: number;
  reusableArea: number;
};

const evaluateLayout = (
  plannedSheets: PlannedSheet[],
  pieces: OptimizationPieceWithPiece[],
  kerf: number,
): LayoutQuality => {
  const metrics = calculateMetrics(plannedSheets, pieces);
  const reusableArea = plannedSheets.reduce((total, sheet) => {
    const remainingAreas = calculateRemainingAreas(
      sheet.width,
      sheet.height,
      sheet.items.map(({ x, y, width, height }) => ({
        x,
        y,
        width,
        height,
      })),
      kerf,
    );

    return (
      total +
      remainingAreas.reduce(
        (areaTotal, area) =>
          area.status === "PENDING"
            ? areaTotal + area.width * area.height
            : areaTotal,
        0,
      )
    );
  }, 0);

  return {
    sheetCount: metrics.sheetCount,
    fullSheetCount: plannedSheets.filter(
      (sheet) => sheet.type === SheetType.FULL,
    ).length,
    totalSheetArea: metrics.totalSheetArea,
    reusableArea,
  };
};

const isBetterLayout = (candidate: LayoutQuality, current: LayoutQuality) => {
  if (candidate.sheetCount !== current.sheetCount) {
    return candidate.sheetCount < current.sheetCount;
  }
  if (candidate.fullSheetCount !== current.fullSheetCount) {
    return candidate.fullSheetCount < current.fullSheetCount;
  }
  if (candidate.totalSheetArea !== current.totalSheetArea) {
    return candidate.totalSheetArea < current.totalSheetArea;
  }
  return candidate.reusableArea > current.reusableArea;
};

const createPieceOrderCandidates = (
  pieces: OptimizationPieceWithPiece[],
): OptimizationPieceWithPiece[][] => {
  const stableTieBreak = (
    a: OptimizationPieceWithPiece,
    b: OptimizationPieceWithPiece,
  ) =>
    a.piece.pieceCode.localeCompare(b.piece.pieceCode) ||
    a.id.localeCompare(b.id);

  const candidates = [
    // Best fit for row packing: place large area pieces first.
    (a: OptimizationPieceWithPiece, b: OptimizationPieceWithPiece) =>
      getPieceArea(b.piece) - getPieceArea(a.piece) || stableTieBreak(a, b),
    // Long, narrow pieces often determine whether a row can be reused.
    (a: OptimizationPieceWithPiece, b: OptimizationPieceWithPiece) =>
      Math.max(b.piece.width, b.piece.height) -
        Math.max(a.piece.width, a.piece.height) ||
      getPieceArea(b.piece) - getPieceArea(a.piece) ||
      stableTieBreak(a, b),
    // Large short sides first can make denser rows for mixed dimensions.
    (a: OptimizationPieceWithPiece, b: OptimizationPieceWithPiece) =>
      Math.min(b.piece.width, b.piece.height) -
        Math.min(a.piece.width, a.piece.height) ||
      getPieceArea(b.piece) - getPieceArea(a.piece) ||
      stableTieBreak(a, b),
    (a: OptimizationPieceWithPiece, b: OptimizationPieceWithPiece) =>
      b.piece.width - a.piece.width ||
      b.piece.height - a.piece.height ||
      stableTieBreak(a, b),
    (a: OptimizationPieceWithPiece, b: OptimizationPieceWithPiece) =>
      b.piece.height - a.piece.height ||
      b.piece.width - a.piece.width ||
      stableTieBreak(a, b),
  ];

  const uniqueOrders = new Map<string, OptimizationPieceWithPiece[]>();
  for (const compare of candidates) {
    const ordered = [...pieces].sort(compare);
    const signature = ordered.map((piece) => piece.id).join("|");
    uniqueOrders.set(signature, ordered);
  }
  return [...uniqueOrders.values()];
};

/**
 * Persist generated optimization layout.
 *
 * IMPORTANT:
 * OptimizationSheet.sheetId remains NULL.
 *
 * The layout is virtual until the user selects it.
 * Physical inventory is allocated during layout selection.
 */

const persistLayout = async (
  materialGroupId: string,
  plannedSheets: PlannedSheet[],
  metrics: ReturnType<typeof calculateMetrics>,
  kerf: number,
) => {
  await prisma.$transaction(async (tx) => {
    const group = await tx.optimizationMaterialGroup.findUniqueOrThrow({
      where: { id: materialGroupId },
      select: { optimizationId: true },
    });
    await lockOptimizationStatus(tx, group.optimizationId);

    const layout = await tx.optimizationLayout.create({
      data: {
        materialGroupId,
        status: "GENERATED",
        efficiencyPercent: metrics.efficiencyPercent,
        totalWasteArea: metrics.totalWasteArea,
        totalSheetArea: metrics.totalSheetArea,
        sheetCount: metrics.sheetCount,
      },
    });

    for (const plannedSheet of plannedSheets) {
      const optimizationSheet = await tx.optimizationSheet.create({
        data: {
          layoutId: layout.id,
          sheetId: null,
          sheetNo: plannedSheet.sheetNo,
          grainDirection: plannedSheet.grainDirection,
          width: plannedSheet.width,
          height: plannedSheet.height,
        },
      });

      if (plannedSheet.items.length > 0) {
        await tx.optimizationLayoutItem.createMany({
          data: plannedSheet.items.map((item) => ({
            optimizationSheetId: optimizationSheet.id,
            optimizationPieceId: item.optimizationPieceId,
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
            rotated: item.rotated,
          })),
        });
      }

      const remainingAreas = calculateRemainingAreas(
        plannedSheet.width,
        plannedSheet.height,
        plannedSheet.items.map((item) => ({
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
        })),
        kerf,
      );

      if (remainingAreas.length > 0) {
        await tx.optimizationRemainingArea.createMany({
          data: remainingAreas.map((area) => ({
            optimizationSheetId: optimizationSheet.id,
            x: area.x,
            y: area.y,
            width: area.width,
            height: area.height,
            status: area.status,
          })),
        });
      }
    }

    const updatedGroup = await tx.optimizationMaterialGroup.update({
      where: {
        id: materialGroupId,
      },
      data: {
        status: "COMPLETED",
      },
      select: { optimizationId: true },
    });

    await syncOptimizationStatus(tx, updatedGroup.optimizationId);
  });
};

/**
 * Run optimization for one material group.
 *
 * V1:
 * - deterministic
 * - row based
 * - largest pieces first
 * - supports rotation
 * - supports different physical sheet sizes
 * - prefers offcuts
 * - does not reserve inventory
 */
export const runOptimizationMaterialGroup = async (materialGroupId: string) => {
  const materialGroup = await prisma.optimizationMaterialGroup.findUnique({
    where: {
      id: materialGroupId,
    },
    include: {
      material: true,

      optimization: { include: { order: true } },

      pieces: {
        include: {
          piece: {
            include: {
              part: {
                select: {
                  thickness: true,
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
  });

  if (!materialGroup) {
    throw new Error("Optimization material group not found");
  }

  if (materialGroup.optimization.status === OptimizationStatus.CANCELLED) {
    throw new Error("Cannot optimize a cancelled optimization");
  }

  /**
   * Claim first.
   *
   * This prevents two API requests from running
   * the same material group simultaneously.
   */
  const claimResult = await prisma.$transaction(async (tx) => {
    await lockOptimizationStatus(tx, materialGroup.optimizationId);
    const result = await tx.optimizationMaterialGroup.updateMany({
      where: {
        id: materialGroupId,
        status: {
          in: ["READY", "FAILED"],
        },
      },
      data: {
        status: "OPTIMIZING",
      },
    });

    if (result.count === 1) {
      const group = await tx.optimizationMaterialGroup.findUniqueOrThrow({
        where: { id: materialGroupId },
        select: { optimizationId: true },
      });
      await syncOptimizationStatus(tx, group.optimizationId);
    }

    return result;
  });

  if (claimResult.count !== 1) {
    throw new Error(
      "Material group is already being optimized or has already been optimized",
    );
  }

  let optimizationStarted = true;

  try {
    if (materialGroup.pieces.length === 0) {
      throw new Error("No pieces found for optimization");
    }

    /**
     * Get currently available physical sheets.
     *
     * READ ONLY.
     */
    if (
      !materialGroup.material.thickness ||
      materialGroup.material.companyId !==
        materialGroup.optimization.companyId ||
      materialGroup.pieces.some(
        (p) => p.piece.part.thickness !== materialGroup.material.thickness,
      )
    )
      throw new Error("Part thickness must match material thickness");
    const availableSheets = await prisma.sheet.findMany({
      where: {
        companyId: materialGroup.material.companyId,
        warehouse: {
          status: "ACTIVE",
          factoryId: materialGroup.optimization.order.factoryId,
          factory: { isActive: true },
        },
        materialId: materialGroup.materialId,
        status: "AVAILABLE",
      },

      orderBy: [
        {
          type: "asc",
        },
        {
          createdAt: "asc",
        },
      ],

      select: {
        id: true,

        width: true,
        height: true,

        type: true,

        grainDirection: true,

        createdAt: true,
      },
    });

    if (availableSheets.length === 0) {
      throw new Error(
        `No available sheets found for ${materialGroup.material.name}`,
      );
    }

    /**
     * Validate every piece against at least one
     * available physical sheet.
     */
    for (const optimizationPiece of materialGroup.pieces) {
      const piece = optimizationPiece.piece;

      const canFit = availableSheets.some((sheet) =>
        canPieceFitSheet(piece, sheet),
      );

      if (!canFit) {
        throw new Error(
          `Piece ${piece.pieceCode} (${piece.width}x${piece.height}) cannot fit on any available sheet`,
        );
      }
    }

    /**
     * Try several deterministic orderings. Shelf packing is sensitive to
     * placement order, so keep the best valid result instead of relying on
     * one piece sort.
     */
    const pieceOrders = createPieceOrderCandidates(materialGroup.pieces);
    let bestLayout: PlannedSheet[] | null = null;
    let bestQuality: LayoutQuality | null = null;
    let lastLayoutError: unknown;

    for (const orderedPieces of pieceOrders) {
      try {
        const candidateLayout = generateLayout(
          orderedPieces,
          availableSheets,
          materialGroup.optimization.kerf,
        );
        const candidateQuality = evaluateLayout(
          candidateLayout,
          orderedPieces,
          materialGroup.optimization.kerf,
        );

        if (!bestQuality || isBetterLayout(candidateQuality, bestQuality)) {
          bestLayout = candidateLayout;
          bestQuality = candidateQuality;
        }
      } catch (error) {
        lastLayoutError = error;
      }
    }

    if (!bestLayout) {
      if (lastLayoutError instanceof Error) throw lastLayoutError;
      throw new Error("Unable to generate a valid cutting layout");
    }

    const plannedSheets = bestLayout;

    if (plannedSheets.length === 0) {
      throw new Error("Optimization generated no sheets");
    }

    /**
     * Calculate statistics.
     */
    const metrics = calculateMetrics(plannedSheets, materialGroup.pieces);

    /**
     * Persist layout atomically.
     */
    await persistLayout(
      materialGroupId,
      plannedSheets,
      metrics,
      materialGroup.optimization.kerf,
    );

    optimizationStarted = false;

    /**
     * Return complete material group.
     */
    return getOptimizationMaterialGroupById(materialGroupId);
  } catch (error) {
    /**
     * Only this invocation can move the group
     * from OPTIMIZING to FAILED.
     */
    if (optimizationStarted) {
      await prisma.$transaction(async (tx) => {
        const existingGroup =
          await tx.optimizationMaterialGroup.findUniqueOrThrow({
            where: { id: materialGroupId },
            select: { optimizationId: true },
          });
        await lockOptimizationStatus(tx, existingGroup.optimizationId);
        const group = await tx.optimizationMaterialGroup.update({
          where: { id: materialGroupId },
          data: { status: "FAILED" },
          select: { optimizationId: true },
        });
        await syncOptimizationStatus(tx, group.optimizationId);
      });
    }

    throw error;
  }
};

/**
 * Get complete optimization material group.
 */
export const getOptimizationMaterialGroupById = async (
  materialGroupId: string,
) => {
  return prisma.optimizationMaterialGroup.findUnique({
    where: {
      id: materialGroupId,
    },

    include: {
      optimization: {
        select: {
          id: true,
          optimizationNo: true,
          orderId: true,
          status: true,
          kerf: true,
        },
      },

      material: true,

      pieces: {
        include: {
          piece: {
            include: {
              pieceProcesses: {
                select: {
                  processTypeId: true,
                  status: true,
                },
              },
              part: {
                select: {
                  id: true,
                  name: true,
                  materialId: true,
                  thickness: true,
                  grain: true,
                  grainDirection: true,
                  rotatable: true,
                },
              },
            },
          },
        },
      },

      layouts: {
        orderBy: {
          createdAt: "desc",
        },

        include: {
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

                select: {
                  id: true,

                  x: true,
                  y: true,

                  width: true,
                  height: true,

                  status: true,

                  createdAt: true,
                },
              },

              layoutItems: {
                include: {
                  optimizationPiece: {
                    include: {
                      piece: {
                        include: {
                          part: {
                            select: {
                              id: true,
                              name: true,
                              materialId: true,
                              thickness: true,
                              grain: true,
                              grainDirection: true,
                              rotatable: true,
                            },
                          },
                          pieceProcesses: {
                            select: {
                              processTypeId: true,
                              status: true,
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
      },
    },
  });
};

/**
 * Update material group status.
 */
export const updateOptimizationMaterialGroupStatus = async (
  materialGroupId: string,
  status: OptimizationMaterialGroupStatus,
) => {
  return prisma.$transaction(async (tx) => {
    const existingGroup = await tx.optimizationMaterialGroup.findUniqueOrThrow({
      where: { id: materialGroupId },
      select: { optimizationId: true },
    });
    await lockOptimizationStatus(tx, existingGroup.optimizationId);
    const group = await tx.optimizationMaterialGroup.update({
      where: { id: materialGroupId },
      data: { status },
    });
    await syncOptimizationStatus(tx, group.optimizationId);
    return group;
  });
};
