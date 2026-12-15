import { log } from "node:console";
import { prisma } from "../../config/prisma.js";
export const getOptimizationSheetById = async (sheetId: string) => {
  const optimizationSheet = await prisma.optimizationSheet.findUnique({
    where: {
      id: sheetId,
    },

    select: {
      id: true,
      sheetNo: true,

      sheetId: true,

      width: true,
      height: true,
      createdAt: true,
      updatedAt: true,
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
      // Physical inventory sheet
      sheet: {
        select: {
          id: true,
          status: true,
          type: true,
          width: true,
          height: true,
          material: {
            select: { thickness: true },
          },
        },
      },

      // Optimization layout
      layout: {
        select: {
          id: true,
          status: true,
          efficiencyPercent: true,
          totalWasteArea: true,
          totalSheetArea: true,

          materialGroup: {
            select: {
              id: true,
              status: true,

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
        },
      },

      // Pieces placed on this sheet
      layoutItems: {
        orderBy: {
          createdAt: "asc",
        },

        select: {
          id: true,

          x: true,
          y: true,
          width: true,
          height: true,
          rotated: true,

          optimizationPiece: {
            select: {
              id: true,

              piece: {
                select: {
                  id: true,
                  width: true,
                  height: true,
                  // quantity: true,

                  // grainDirection: true,

                  // edgeBandTop: true,
                  // edgeBandBottom: true,
                  // edgeBandLeft: true,
                  // edgeBandRight: true,

                  part: {
                    select: {
                      id: true,
                      name: true,
                      materialId: true,

                      orderItem: {
                        select: {
                          id: true,
                          name: true,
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

  if (!optimizationSheet) return null;

  return {
    ...optimizationSheet,
    thickness: optimizationSheet.layout.materialGroup.material.thickness,
    utilizationPercent:
      (optimizationSheet.layoutItems.reduce(
        (total, item) => total + item.width * item.height,
        0,
      ) /
        (optimizationSheet.width * optimizationSheet.height)) *
      100,
    wasteArea: optimizationSheet.remainingAreas.reduce(
      (total, area) => total + area.width * area.height,
      0,
    ),
  };
};
