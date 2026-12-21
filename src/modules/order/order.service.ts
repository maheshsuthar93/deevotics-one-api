import { prisma } from "../../config/prisma.js";
import { Prisma } from "../../generated/browser.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";
import { OrderStatus, ProcessStatus } from "../../generated/browser.js";
type CreateOrderData = Prisma.OrderUncheckedCreateInput;

type UpdateOrderData = Prisma.OrderUncheckedUpdateInput;

const normalizeDateTime = (value: string): Date => {
  const withTimezone = /(?:Z|[+-]\d{2}:\d{2})$/i.test(value)
    ? value
    : `${value}Z`;
  const date = new Date(withTimezone);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid delivery date");
  }
  return date;
};

export const getOrders = async (
  page: number,
  limit: number,
  companyId: string,
  search = "",
) => {
  const skip = (page - 1) * limit;
  const where: Prisma.OrderWhereInput = { companyId, isDeleted: false };
  const searchTerm = search.trim();
  if (searchTerm) {
    const orderNumber = Number(searchTerm.replace(/^ORD-/i, ""));
    where.OR = [
      ...(Number.isSafeInteger(orderNumber) ? [{ orderNumber }] : []),
      { orderCode: { contains: searchTerm, mode: "insensitive" } },
      {
        customer: {
          is: {
            name: { contains: searchTerm, mode: "insensitive" },
          },
        },
      },
      {
        project: {
          is: {
            name: { contains: searchTerm, mode: "insensitive" },
          },
        },
      },
      {
        factory: {
          is: {
            name: { contains: searchTerm, mode: "insensitive" },
          },
        },
      },
    ];
  }

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip,
      take: limit,
      orderBy: {
        createdAt: "desc",
      },
      include: {
        customer: true,
        project: true,
        factory: {
          select: {
            id: true,
            name: true,
          },
        },
      },
    }),

    prisma.order.count({ where }),
  ]);

  return {
    data: orders,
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

export const getOrderAnalytics = async (companyId: string) => {
  const where: Prisma.OrderWhereInput = { companyId, isDeleted: false };
  const [total, active, completed] = await Promise.all([
    prisma.order.count({ where }),

    prisma.order.count({
      where: {
        ...where,
        status: OrderStatus.IN_PRODUCTION,
      },
    }),

    prisma.order.count({
      where: {
        ...where,
        status: OrderStatus.COMPLETED,
      },
    }),
  ]);

  return {
    total,
    active,
    completed,
  };
};

export const createOrder = async (
  data: Omit<CreateOrderData, "orderNumber" | "orderCode" | "companyId">,
  companyId: string,
  transaction?: Prisma.TransactionClient,
) => {
  const isProjectExists = !data.projectId || await (transaction ?? prisma).project.findFirst({
    where: {
      id: data.projectId, customerId:data.customerId,
      companyId,
    },
  });

  if (!isProjectExists) {
    throw new Error("Project not found");
  }

  const isCustomerExists = await (transaction ?? prisma).customer.findFirst({
    where: {
      id: data.customerId,
      companyId,
    },
  });

  if (!isCustomerExists) {
    throw new Error("Customer not found");
  }

  const isFactoryExists = await (transaction ?? prisma).factory.findFirst({
    where: {
      id: data.factoryId,
      companyId,
    },
  });

  if (!isFactoryExists) {
    throw new Error("Factory not found");
  }
  const deliveryDate =
    typeof data.deliveryDate === "string"
      ? normalizeDateTime(data.deliveryDate)
      : data.deliveryDate;
  const write = async (tx: Prisma.TransactionClient) => {
    const year = new Date().getFullYear();
    const [orderNumber, codeSequence] = await Promise.all([
      nextCompanyCodeSequence(tx, companyId, "orderNumber"),
      nextCompanyCodeSequence(tx, companyId, `orderCode:${year}`),
    ]);

    return tx.order.create({
      data: {
        ...data,
        deliveryDate,
        companyId,
        orderNumber,
        orderCode: `ORD-${year}-${String(codeSequence).padStart(6, "0")}`,
      },
      include: {
        customer: true,
        project: true,
      },
    });
  };
  return transaction ? write(transaction) : prisma.$transaction(write);
};

export const getOrderById = async (id: string, companyId: string) => {
  const order = await prisma.order.findFirst({
    where: { id, companyId },
    include: {
      customer: true,
      project: true,
      items: {
        include: {
          _count: {
            select: {
              parts: true,
            },
          },
          parts: {
            include: {
              _count: {
                select: {
                  pieces: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!order) return null;

  const totalItems = order.items.length;

  const totalParts = order.items.reduce(
    (total, item) => total + item._count.parts,
    0,
  );

  const totalPieces = order.items.reduce(
    (total, item) =>
      total +
      item.parts.reduce((partTotal, part) => partTotal + part._count.pieces, 0),
    0,
  );

  return {
    ...order,
    counts: {
      totalItems,
      totalParts,
      totalPieces,
    },
  };
};

export const updateOrder = async (
  id: string,
  companyId: string,
  data: UpdateOrderData,
) => {
  const updateData = {
    ...data,
    ...(typeof data.deliveryDate === "string" && {
      deliveryDate: normalizeDateTime(data.deliveryDate),
    }),
  };
  const existingOrder = await prisma.order.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!existingOrder) {
    return null;
  }

  const requestedStatus =
    typeof data.status === "string" ? data.status : undefined;
  if (requestedStatus && requestedStatus !== existingOrder.status) {
    const allowedNextStatuses: Partial<Record<OrderStatus, OrderStatus[]>> = {
      [OrderStatus.DRAFT]: [OrderStatus.APPROVED, OrderStatus.CANCELLED],
      [OrderStatus.APPROVED]: [OrderStatus.CANCELLED],
    };

    if (
      !allowedNextStatuses[existingOrder.status]?.includes(
        requestedStatus as OrderStatus,
      )
    ) {
      throw new Error(
        `Order cannot transition from ${existingOrder.status} to ${requestedStatus}`,
      );
    }
  }

  if (
    data.factoryId &&
    data.factoryId !== existingOrder.factoryId &&
    (await prisma.order.count({
      where: {
        id,
        companyId,
        OR: [{ optimizations: { some: {} } }, { packages: { some: {} } }],
      },
    }))
  ) {
    throw new Error(
      "Cannot move an order with optimizations or packages to another factory",
    );
  }
  const [project, customer, factory] = await Promise.all([
    data.projectId
      ? prisma.project.findFirst({
          where: { id: data.projectId as string, companyId },
          select: { id: true },
        })
      : true,
    data.customerId
      ? prisma.customer.findFirst({
          where: { id: data.customerId as string, companyId },
          select: { id: true },
        })
      : true,
    data.factoryId
      ? prisma.factory.findFirst({
          where: { id: data.factoryId as string, companyId },
          select: { id: true },
        })
      : true,
  ]);
  if (!project || !customer || !factory) {
    throw new Error(
      "Project, customer, and factory must belong to your company",
    );
  }

  if (requestedStatus && requestedStatus !== existingOrder.status) {
    const updateResult = await prisma.order.updateMany({
      where: {
        id,
        companyId,
        status: existingOrder.status,
      },
      data: updateData,
    });

    if (updateResult.count !== 1) {
      throw new Error(
        "Order status changed before the update could be applied",
      );
    }

    return prisma.order.findFirst({
      where: { id, companyId },
      include: {
        customer: true,
        project: true,
      },
    });
  }

  return prisma.order.update({
    where: {
      id,
    },
    data: updateData,
    include: {
      customer: true,
      project: true,
    },
  });
};

export const deleteOrder = async (id: string, companyId: string) => {
  const existingOrder = await prisma.order.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!existingOrder) {
    return null;
  }

  return prisma.order.delete({
    where: {
      id,
    },
  });
};

export const getOptimizationsByOrderId = async (orderId: string) => {
  return prisma.optimization.findMany({
    where: {
      orderId,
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
          id: true,

          material: {
            select: {
              id: true,
              name: true,
              code: true,
              thickness: true,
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

    orderBy: {
      createdAt: "desc",
    },
  });
};

export const generatePiecesForOrder = async (orderId: string) => {
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: orderId },
      select: { companyId: true },
    });
    if (!order) throw new Error("Order not found");

    const parts = await tx.orderPart.findMany({
      where: {
        orderItem: { orderId },
        isDeleted: false,
      },
      orderBy: { createdAt: "asc" },
    });
    if (parts.length === 0) throw new Error("No parts found for this order");

    const existingPieces = await tx.piece.findMany({
      where: {
        part: { orderItem: { orderId } },
      },
      select: { partId: true, pieceNumber: true, isDeleted: true },
    });
    const existingCountByPart = new Map<string, number>();
    const lastPieceNumberByPart = new Map<string, number>();
    for (const piece of existingPieces) {
      if (!piece.isDeleted) {
        existingCountByPart.set(
          piece.partId,
          (existingCountByPart.get(piece.partId) ?? 0) + 1,
        );
      }
      lastPieceNumberByPart.set(
        piece.partId,
        Math.max(
          lastPieceNumberByPart.get(piece.partId) ?? 0,
          piece.pieceNumber,
        ),
      );
    }

    const missingByPart = parts
      .map((part) => ({
        part,
        count: Math.max(
          0,
          part.quantity - (existingCountByPart.get(part.id) ?? 0),
        ),
      }))
      .filter(({ count }) => count > 0);
    const totalMissing = missingByPart.reduce(
      (total, item) => total + item.count,
      0,
    );
    if (totalMissing === 0) {
      return { orderId, generatedPieces: 0, partsProcessed: 0 };
    }

    const lastCodeSequence = await nextCompanyCodeSequence(
      tx,
      order.companyId,
      "pieceCode",
      totalMissing,
    );
    let nextCodeSequence = lastCodeSequence - totalMissing + 1;
    const piecesToCreate: Prisma.PieceCreateManyInput[] = [];
    for (const { part, count } of missingByPart) {
      const firstPieceNumber = (lastPieceNumberByPart.get(part.id) ?? 0) + 1;
      for (let index = 0; index < count; index++) {
        piecesToCreate.push({
          companyId: order.companyId,
          pieceNumber: firstPieceNumber + index,
          partId: part.id,
          pieceCode: `P-${String(nextCodeSequence++).padStart(6, "0")}`,
          width: part.width,
          height: part.height,
          thickness: part.thickness,
          edgeBandTop: part.edgeBandTop,
          edgeBandBottom: part.edgeBandBottom,
          edgeBandLeft: part.edgeBandLeft,
          edgeBandRight: part.edgeBandRight,
        });
      }
    }

    await tx.piece.createMany({ data: piecesToCreate });

    return {
      orderId,
      generatedPieces: piecesToCreate.length,
      partsProcessed: missingByPart.length,
    };
  });
};

export const getOrderDropdownOptions = async (
  projectId: string,
  companyId: string,
) => {
  const project = await prisma.project.findFirst({
    where: { id: projectId, companyId },
    select: { id: true },
  });

  if (!project) {
    throw new Error("Project not found");
  }

  return prisma.order.findMany({
    where: {
      projectId,
      isDeleted: false,
      shipment: { is: null },
    },
    select: {
      id: true,
      orderNumber: true,
      orderCode: true,
      status: true,
      deliveryDate: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });
};
