import { prisma } from "../../config/prisma.js";
import {
  OrderStatus,
  ProcessStatus,
  Prisma,
} from "../../generated/client.js";
import { padNumber } from "../../utils/appUtil.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";
type CreatePieceData = {
  width: number;
  height: number;
  thickness: number;
  barcode?: string;
  qrCode?: string;
  edgeBandTop?: number;
  edgeBandBottom?: number;
  edgeBandLeft?: number;
  edgeBandRight?: number;
};
export const getPiecesByPartId = async (
  page: number,
  limit: number,
  partId: string,
  companyId: string,
) => {
  const skip = (page - 1) * limit;

  const [pieces, total] = await Promise.all([
    prisma.piece.findMany({
      skip,
      take: limit,
      where: {
        partId,
        isDeleted: false,
        part: {
          orderItem: { order: { companyId } },
        },
      },
      include: {
        pieceProcesses: {
          orderBy: {
            processType: {
              sequenceOrder: "asc",
            },
          },
          select: {
            id: true,
            status: true,
            remarks: true,
            machineId: true,
            operatorId: true,
            startedAt: true,
            completedAt: true,
            processType: {
              select: {
                id: true,
                name: true,
                sequenceOrder: true,
              },
            },
          },
        },
      },
      orderBy: {
        pieceNumber: "asc",
      },
    }),

    prisma.piece.count({
      where: {
        partId,
        isDeleted: false,
        part: {
          orderItem: { order: { companyId } },
        },
      },
    }),
  ]);

  const processTypes = await prisma.processType.findMany({
    where: { companyId },
    orderBy: {
      sequenceOrder: "asc",
    },
    select: {
      id: true,
      name: true,
      sequenceOrder: true,
    },
  });

  const data = pieces.map((piece) => {
    const processMap = new Map(
      piece.pieceProcesses.map((process) => [process.processType.id, process]),
    );

    const processes = processTypes.map((processType) => {
      const pieceProcess = processMap.get(processType.id);

      return {
        id: pieceProcess?.id ?? null,
        processType,
        status: pieceProcess?.status ?? ProcessStatus.PENDING,
        remarks: pieceProcess?.remarks ?? null,
        machineId: pieceProcess?.machineId ?? null,
        operatorId: pieceProcess?.operatorId ?? null,
        startedAt: pieceProcess?.startedAt ?? null,
        completedAt: pieceProcess?.completedAt ?? null,
      };
    });

    return {
      ...piece,
      pieceProcesses: undefined,
      processes,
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

export const createPiece = async (partId: string, data: CreatePieceData) => {
  return prisma.$transaction(
    async (tx) => {
      const part = await tx.orderPart.findFirst({
        where: { id: partId },
        select: {
          id: true,
          orderItem: { select: { order: { select: { companyId: true } } } },
        },
      });
      if (!part) throw new Error("Part not found");
      const companyId = part.orderItem.order.companyId;
      const pieceNumber = await generatePieceNumber(partId, tx);
      const pieceCode = await generatePieceCode(tx, companyId);

      return tx.piece.create({
        data: {
          ...data,
          partId,
          companyId,
          pieceNumber,
          pieceCode,
        },
      });
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    },
  );
};

export const getPieceById = async (id: string, companyId: string) => {
  const piece = await prisma.piece.findFirst({
    where: {
      id,
      isDeleted: false,
      part: {
        orderItem: { order: { companyId } },
      },
    },
    include: {
      part: {
        select: {
          grain: true,
          grainDirection: true,
          rotatable: true,
          name: true,
          material: { select: { name: true } },
          orderItem: {
            select: {
              order: { select: { orderCode: true } },
            },
          },
        },
      },
      pieceProcesses: {
        orderBy: {
          processType: {
            sequenceOrder: "asc",
          },
        },
        select: {
          id: true,
          status: true,
          remarks: true,
          machineId: true,
          operatorId: true,
          startedAt: true,
          completedAt: true,
          processType: {
            select: {
              id: true,
              name: true,
              sequenceOrder: true,
            },
          },
        },
      },
    },
  });

  if (!piece) {
    throw new Error("Piece not found");
  }

  const processTypes = await prisma.processType.findMany({
    where: { companyId },
    orderBy: {
      sequenceOrder: "asc",
    },
    select: {
      id: true,
      name: true,
      sequenceOrder: true,
    },
  });

  const processMap = new Map(
    piece.pieceProcesses.map((process) => [process.processType.id, process]),
  );

  const processes = processTypes.map((processType) => {
    const pieceProcess = processMap.get(processType.id);

    return {
      id: pieceProcess?.id ?? null,
      processType,
      status: pieceProcess?.status ?? ProcessStatus.PENDING,
      remarks: pieceProcess?.remarks ?? null,
      machineId: pieceProcess?.machineId ?? null,
      operatorId: pieceProcess?.operatorId ?? null,
      startedAt: pieceProcess?.startedAt ?? null,
      completedAt: pieceProcess?.completedAt ?? null,
    };
  });

  return {
    ...piece,
    partName: piece.part.name,
    materialName: piece.part.material.name,
    orderCode: piece.part.orderItem.order.orderCode,
    pieceProcesses: undefined,
    processes,
  };
};

export const getPieceByCode = async (pieceCode: string, companyId: string) => {
  const piece = await prisma.piece.findFirst({
    where: {
      pieceCode,
      isDeleted: false,
      part: { orderItem: { order: { companyId } } },
    },
    select: { id: true },
  });

  if (!piece) return null;
  return getPieceById(piece.id, companyId);
};

export const updatePiece = async (
  id: string,
  data: Prisma.PieceUpdateInput,
) => {
  return prisma.piece.update({
    where: {
      id,
    },
    data,
  });
};

export const updatePieceProcessStatus = async (
  pieceId: string,
  processTypeId: string,
  companyId: string,
  status: ProcessStatus,
  remarks?: string,
  machineId?: string,
  operatorId?: string,
) => {
  return prisma.$transaction(async (tx) => {
    // 1. Validate piece and get its order
    const piece = await tx.piece.findFirst({
      where: {
        id: pieceId,
        isDeleted: false,
        part: {
          orderItem: { order: { companyId } },
        },
      },
      select: {
        id: true,
        part: {
          select: {
            orderItem: {
              select: {
                orderId: true,
              },
            },
          },
        },
      },
    });

    if (!piece) {
      throw new Error("Piece not found");
    }

    const orderId = piece.part.orderItem.orderId;

    if (status !== ProcessStatus.PENDING) {
      const order = await tx.order.findFirst({
        where: { id: orderId, companyId },
        select: { status: true },
      });
      if (!order) {
        throw new Error("Order not found");
      }
      if (
        order.status !== OrderStatus.APPROVED &&
        order.status !== OrderStatus.IN_PRODUCTION
      ) {
        throw new Error("Order must be approved before production can start");
      }
    }

    // 2. Validate process type
    const processType = await tx.processType.findUnique({
      where: {
        id: processTypeId,
        companyId,
      },
      select: {
        id: true,
      },
    });

    if (!processType) {
      throw new Error("Process type not found");
    }

    // 3. Get existing process
    const existingProcess = await tx.pieceProcess.findUnique({
      where: {
        pieceId_processTypeId: {
          pieceId,
          processTypeId,
        },
      },
    });

    const now = new Date();

    const data: Prisma.PieceProcessUncheckedUpdateInput = {
      status,
    };

    if (remarks !== undefined) {
      data.remarks = remarks;
    }

    if (machineId !== undefined) {
      data.machineId = machineId;
    }

    if (operatorId !== undefined) {
      data.operatorId = operatorId;
    }

    if (
      status === ProcessStatus.IN_PROGRESS ||
      status === ProcessStatus.FAILED ||
      status === ProcessStatus.COMPLETED
    ) {
      if (!existingProcess?.startedAt) {
        data.startedAt = now;
      }
    }

    if (status === ProcessStatus.IN_PROGRESS) {
      data.completedAt = null;
    }

    if (status === ProcessStatus.FAILED) {
      data.completedAt = null;
    }

    if (status === ProcessStatus.COMPLETED) {
      data.completedAt = now;
    }

    if (status === ProcessStatus.PENDING) {
      data.startedAt = null;
      data.completedAt = null;
    }

    // 4. Update current piece process
    const pieceProcess = await tx.pieceProcess.upsert({
      where: {
        pieceId_processTypeId: {
          pieceId,
          processTypeId,
        },
      },
      create: {
        pieceId,
        processTypeId,
        status,
        remarks,
        machineId,
        operatorId,
        startedAt:
          status === ProcessStatus.IN_PROGRESS ||
          status === ProcessStatus.FAILED ||
          status === ProcessStatus.COMPLETED
            ? now
            : null,
        completedAt: status === ProcessStatus.COMPLETED ? now : null,
      },
      update: data,
    });

    if (status !== ProcessStatus.PENDING) {
      await tx.order.updateMany({
        where: {
          id: orderId,
          companyId,
          status: OrderStatus.APPROVED,
        },
        data: {
          status: OrderStatus.IN_PRODUCTION,
        },
      });
    }

    // 5. Only check order completion when a process becomes COMPLETED
    if (status !== ProcessStatus.COMPLETED) {
      return pieceProcess;
    }

    // 6. Get all active pieces belonging to this order
    const pieces = await tx.piece.findMany({
      where: {
        isDeleted: false,
        part: {
          orderItem: {
            orderId,
          },
        },
      },
      select: {
        id: true,
        pieceProcesses: {
          select: {
            processTypeId: true,
            status: true,
          },
        },
      },
    });

    // 7. Get all configured process types
    const processTypes = await tx.processType.findMany({
      where: { companyId },
      select: {
        id: true,
      },
    });

    // 8. Check every piece has every process completed
    const productionCompleted =
      pieces.length > 0 &&
      processTypes.length > 0 &&
      pieces.every((piece) => {
        return processTypes.every((processType) => {
          const process = piece.pieceProcesses.find(
            (item) => item.processTypeId === processType.id,
          );

          return process?.status === ProcessStatus.COMPLETED;
        });
      });

    // 9. Complete order automatically
    if (productionCompleted) {
      await tx.order.updateMany({
        where: {
          id: orderId,
          companyId,
          status: {
            in: [OrderStatus.APPROVED, OrderStatus.IN_PRODUCTION],
          },
        },
        data: {
          status: OrderStatus.COMPLETED,
        },
      });
    }

    return pieceProcess;
  });
};

export const deletePiece = async (id: string) => {
  return prisma.piece.update({
    where: {
      id,
    },
    data: {
      isDeleted: true,
    },
  });
};

export const generatePiecesForPart = async (part: {
  id: string;
  quantity: number;
  width: number;
  height: number;
  thickness: number;
  edgeBandTop: number | null;
  edgeBandBottom: number | null;
  edgeBandLeft: number | null;
  edgeBandRight: number | null;
}) => {
  return prisma.$transaction(async (tx) => {
    const partRecord = await tx.orderPart.findFirst({
      where: { id: part.id },
      select: {
        id: true,
        orderItem: { select: { order: { select: { companyId: true } } } },
      },
    });
    if (!partRecord) throw new Error("Part not found");
    const companyId = partRecord.orderItem.order.companyId;

    const existingPieces = await tx.piece.count({
      where: {
        partId: part.id,
        isDeleted: false,
      },
    });

    if (existingPieces > 0) {
      throw new Error("Pieces have already been generated for this part");
    }

    const lastPiece = await tx.piece.findFirst({
      where: {
        partId: part.id,
      },
      orderBy: {
        pieceNumber: "desc",
      },
      select: {
        pieceNumber: true,
      },
    });

    const startingPieceNumber = (lastPiece?.pieceNumber ?? 0) + 1;

    const lastCodeSequence = await nextCompanyCodeSequence(
      tx,
      companyId,
      "pieceCode",
      part.quantity,
    );
    const startingCodeNumber = lastCodeSequence - part.quantity + 1;

    const piecesData = Array.from({ length: part.quantity }, (_, index) => ({
      partId: part.id,
      companyId,
      pieceNumber: startingPieceNumber + index,
      pieceCode: `P-${String(startingCodeNumber + index).padStart(6, "0")}`,
      width: part.width,
      height: part.height,
      thickness: part.thickness,
      edgeBandTop: part.edgeBandTop,
      edgeBandBottom: part.edgeBandBottom,
      edgeBandLeft: part.edgeBandLeft,
      edgeBandRight: part.edgeBandRight,
    }));

    await tx.piece.createMany({
      data: piecesData,
    });

    return tx.piece.findMany({
      where: {
        partId: part.id,
        isDeleted: false,
      },
      orderBy: {
        pieceNumber: "asc",
      },
    });
  });
};

export const getPiecesByOrderId = async (orderId: string) => {
  return prisma.piece.findMany({
    where: {
      isDeleted: false,
      part: {
        orderItem: {
          orderId,
        },
      },
    },
    orderBy: {
      pieceNumber: "asc",
    },
  });
};

export async function generatePieceCode(
  tx: Prisma.TransactionClient,
  companyId: string,
): Promise<string> {
  const sequence = await nextCompanyCodeSequence(tx, companyId, "pieceCode");
  return `P-${padNumber(sequence, 6)}`;
}
export async function generatePieceNumber(
  partId: string,
  tx: Prisma.TransactionClient = prisma,
): Promise<number> {
  const lastPiece = await tx.piece.findFirst({
    where: {
      partId,
    },
    orderBy: {
      pieceNumber: "desc",
    },
    select: {
      pieceNumber: true,
    },
  });

  return (lastPiece?.pieceNumber ?? 0) + 1;
}

export const getAvailablePiecesForPackaging = async (orderId: string) => {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { companyId: true },
  });
  if (!order) return [];

  const [processTypes, pieces] = await Promise.all([
    prisma.processType.findMany({
      where: { companyId: order.companyId },
      select: { id: true },
    }),
    prisma.piece.findMany({
      where: {
        isDeleted: false,
        part: {
          orderItem: {
            orderId,
          },
        },
        packageItems: {
          none: {},
        },
      },
      select: {
        id: true,
        pieceCode: true,
        pieceNumber: true,
        width: true,
        height: true,
        thickness: true,
        barcode: true,
        qrCode: true,
        pieceProcesses: {
          select: { processTypeId: true, status: true },
        },
        part: {
          select: {
            id: true,
            partNumber: true,
            orderItem: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
      orderBy: [{ pieceNumber: "asc" }],
    }),
  ]);

  return pieces.map(({ pieceProcesses, ...piece }) => {
    const processStatuses = processTypes.map(
      ({ id }) =>
        pieceProcesses.find((process) => process.processTypeId === id)?.status ??
        ProcessStatus.PENDING,
    );
    const status = processStatuses.includes(ProcessStatus.FAILED)
      ? "FAILED"
      : processStatuses.includes(ProcessStatus.IN_PROGRESS)
        ? "IN_PROGRESS"
        : processStatuses.length > 0 &&
            processStatuses.every((value) => value === ProcessStatus.COMPLETED)
          ? "COMPLETED"
          : "PENDING";
    return { ...piece, status };
  });
};
