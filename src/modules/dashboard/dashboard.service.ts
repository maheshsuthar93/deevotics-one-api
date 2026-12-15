import { prisma } from "../../config/prisma.js";
import {
  OrderStatus,
  ProjectStatus,
  SheetStatus,
  SheetType,
  ShipmentStatus,
} from "../../generated/browser.js";

export const getDashboardAnalytics = async (companyId: string) => {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);

  const orderWhere = { companyId, isDeleted: false };
  const shipmentWhere = { order: { companyId } };
  const [ordersByStatus, shipmentsByStatus, ordersThisMonth, deliveriesThisMonth,
    totalCustomers, totalProjects, activeProjects, availableSheets, availableOffcuts] = await Promise.all([
    prisma.order.groupBy({
      by: ["status"],
      where: orderWhere,
      _count: { _all: true },
    }),
    prisma.shipment.groupBy({
      by: ["status"],
      where: shipmentWhere,
      _count: { _all: true },
    }),
    prisma.order.count({
      where: { ...orderWhere, createdAt: { gte: monthStart } },
    }),
    prisma.shipment.count({
      where: {
        ...shipmentWhere,
        status: ShipmentStatus.DELIVERED,
        deliveryDate: { gte: monthStart },
      },
    }),
    prisma.customer.count({ where: { companyId } }),
    prisma.project.count({ where: { companyId } }),
    prisma.project.count({
      where: {
        companyId,
        status: {
          in: [ProjectStatus.PLANNING, ProjectStatus.IN_PROGRESS],
        },
      },
    }),
    prisma.sheet.count({
      where: {
        companyId,
        status: SheetStatus.AVAILABLE,
        type: SheetType.FULL,
      },
    }),
    prisma.sheet.count({
      where: {
        companyId,
        status: SheetStatus.AVAILABLE,
        type: SheetType.OFFCUT,
      },
    }),
  ]);

  const orderCounts = new Map(
    ordersByStatus.map(({ status, _count }) => [status, _count._all]),
  );
  const shipmentCounts = new Map(
    shipmentsByStatus.map(({ status, _count }) => [status, _count._all]),
  );

  return {
    totalOrders: ordersByStatus.reduce((total, item) => total + item._count._all, 0),
    draftOrders: orderCounts.get(OrderStatus.DRAFT) ?? 0,
    approvedOrders: orderCounts.get(OrderStatus.APPROVED) ?? 0,
    activeOrders: orderCounts.get(OrderStatus.IN_PRODUCTION) ?? 0,
    completedOrders: orderCounts.get(OrderStatus.COMPLETED) ?? 0,
    shippedOrders: orderCounts.get(OrderStatus.SHIPPED) ?? 0,
    deliveredOrders: orderCounts.get(OrderStatus.DELIVERED) ?? 0,
    cancelledOrders: orderCounts.get(OrderStatus.CANCELLED) ?? 0,
    ordersThisMonth,
    totalCustomers,
    totalProjects,
    activeProjects,
    availableSheets,
    availableOffcuts,
    pendingShipments: shipmentCounts.get(ShipmentStatus.PENDING) ?? 0,
    dispatchedShipments: shipmentCounts.get(ShipmentStatus.DISPATCHED) ?? 0,
    inTransitShipments: shipmentCounts.get(ShipmentStatus.IN_TRANSIT) ?? 0,
    deliveredShipments: shipmentCounts.get(ShipmentStatus.DELIVERED) ?? 0,
    cancelledShipments: shipmentCounts.get(ShipmentStatus.CANCELLED) ?? 0,
    deliveriesThisMonth,
  };
};

export const getOrders = async (page: number, limit: number, companyId: string) => {
  const skip = (page - 1) * limit;
  const where = { companyId, isDeleted: false };

  const [orders, total] = await Promise.all([
    // add customer and project details in order list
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
