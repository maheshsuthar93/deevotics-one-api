import { prisma } from "../../config/prisma.js";
import {
  OrderStatus,
  Prisma,
  ShipmentStatus,
} from "../../generated/browser.js";
import { nextCompanyCodeSequence } from "../../utils/companyCode.js";

const allowedShipmentTransitions: Record<ShipmentStatus, ShipmentStatus[]> = {
  [ShipmentStatus.PENDING]: [
    ShipmentStatus.DISPATCHED,
    ShipmentStatus.CANCELLED,
  ],
  [ShipmentStatus.DISPATCHED]: [ShipmentStatus.IN_TRANSIT],
  [ShipmentStatus.IN_TRANSIT]: [ShipmentStatus.DELIVERED],
  [ShipmentStatus.DELIVERED]: [],
  [ShipmentStatus.CANCELLED]: [],
};

async function dispatchBlocker(
  tx: Prisma.TransactionClient,
  shipmentId: string,
  orderId: string,
) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { status: true },
  });
  if (order.status !== OrderStatus.COMPLETED)
    return "Complete the order before dispatch.";
  const packages = await tx.package.findMany({
    where: { orderId },
    select: { shipmentId: true, status: true },
  });
  if (!packages.length) return "Add at least one package before dispatch.";
  if (packages.some((pkg) => pkg.shipmentId !== shipmentId))
    return "Assign all order packages to this shipment.";
  const missing = await tx.piece.count({
    where: {
      isDeleted: false,
      part: { orderItem: { orderId } },
      packageItems: { none: {} },
    },
  });
  if (missing) return `Pack the remaining ${missing} physical piece(s).`;
  if (packages.some((pkg) => pkg.status !== "LOADED"))
    return "Load all packages before dispatch.";
  return null;
}

const syncOrderWithShipment = async (
  tx: Prisma.TransactionClient,
  orderId: string,
  shipmentStatus: ShipmentStatus,
) => {
  if (shipmentStatus === ShipmentStatus.DISPATCHED) {
    const result = await tx.order.updateMany({
      where: { id: orderId, status: OrderStatus.COMPLETED },
      data: { status: OrderStatus.SHIPPED },
    });
    if (result.count !== 1) {
      throw new Error("Only completed orders can be marked as shipped");
    }
  } else if (shipmentStatus === ShipmentStatus.DELIVERED) {
    const result = await tx.order.updateMany({
      where: { id: orderId, status: OrderStatus.SHIPPED },
      data: { status: OrderStatus.DELIVERED },
    });
    if (result.count !== 1) {
      throw new Error("Only shipped orders can be marked as delivered");
    }
  }
};

const transitionShipmentInTransaction = async (
  tx: Prisma.TransactionClient,
  shipmentId: string,
  companyId: string,
  nextStatus: ShipmentStatus,
) => {
  await tx.$executeRaw`SELECT id FROM "Shipment" WHERE id=${shipmentId} FOR UPDATE`;
  const shipment = await tx.shipment.findFirst({
    where: { id: shipmentId, order: { companyId } },
    select: { id: true, orderId: true, status: true },
  });
  if (!shipment) throw new Error("Shipment not found");

  if (!allowedShipmentTransitions[shipment.status].includes(nextStatus)) {
    throw new Error(
      `Shipment cannot transition from ${shipment.status} to ${nextStatus}`,
    );
  }

  if (nextStatus === ShipmentStatus.DISPATCHED) {
    const blocker = await dispatchBlocker(tx, shipmentId, shipment.orderId);
    if (blocker) throw new Error(blocker);
  }

  const now = new Date();
  const result = await tx.shipment.updateMany({
    where: { id: shipmentId, status: shipment.status },
    data: {
      status: nextStatus,
      ...(nextStatus === ShipmentStatus.DISPATCHED
        ? { dispatchDate: now }
        : {}),
      ...(nextStatus === ShipmentStatus.DELIVERED ? { deliveryDate: now } : {}),
    },
  });
  if (result.count !== 1) {
    throw new Error(
      "Shipment status changed before the update could be applied",
    );
  }

  await syncOrderWithShipment(tx, shipment.orderId, nextStatus);
  return tx.shipment.findUniqueOrThrow({
    where: { id: shipmentId },
    include: { packages: true },
  });
};

export class ShipmentHasPackagesError extends Error {
  constructor() {
    super("Shipment cannot be deleted because it has packages");
    this.name = "ShipmentHasPackagesError";
  }
}

export const getShipments = async (
  page: number,
  limit: number,
  companyId: string,
) => {
  const skip = (page - 1) * limit;

  const [shipments, total] = await Promise.all([
    prisma.shipment.findMany({
      where: { order: { companyId } },
      skip,
      take: limit,
      orderBy: {
        createdAt: "desc",
      },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            orderCode: true,
            customer: {
              select: {
                id: true,
                name: true,
              },
            },
            project: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    }),

    prisma.shipment.count({ where: { order: { companyId } } }),
  ]);

  return {
    data: shipments,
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

export const createShipment = async (
  data: Omit<Prisma.ShipmentUncheckedCreateInput, "shipmentNo" | "companyId">,
  companyId: string,
) => {
  if (data.status && data.status !== ShipmentStatus.PENDING) {
    throw new Error("New shipments must start in PENDING status");
  }

  // Load the order and its project delivery address. The address is copied
  // onto the shipment so later project-address edits do not change this shipment.
  const order = await prisma.order.findFirst({
    where: { id: data.orderId, companyId },
    select: {
      id: true,
      companyId: true,
      project: {
        select: {
          deliveryAddress: true,
          deliveryAddress2: true,
          deliveryCity: true,
          deliveryState: true,
          deliveryPostalCode: true,
          deliveryCountry: true,
        },
      },
    },
  });

  if (!order) {
    throw new Error("Order with this orderId does not exist");
  }

  const existingShipment = await prisma.shipment.findFirst({
    where: { orderId: data.orderId },
    select: { id: true },
  });
  if (existingShipment) {
    throw new Error("An order can have only one shipment");
  }

  if (data.driverId) {
    const driver = await prisma.driver.findFirst({
      where: { id: data.driverId, companyId },
      select: { id: true },
    });

    if (!driver) {
      throw new Error("Driver with this driverId does not exist");
    }
  }

  const projectAddress = order.project;

  return prisma.$transaction(async (tx) => {
    const sequence = await nextCompanyCodeSequence(tx, companyId, "shipmentNo");

    return tx.shipment.create({
      data: {
        ...data,
        shipmentNo: `SHIP-${String(sequence).padStart(4, "0")}`,
        companyId,
        status: ShipmentStatus.PENDING,
        dispatchDate: null,
        deliveryDate: null,
        // Explicit shipment values may override the project defaults.
        deliveryAddress:
          data.deliveryAddress ?? projectAddress?.deliveryAddress ?? null,
        deliveryAddress2:
          data.deliveryAddress2 ?? projectAddress?.deliveryAddress2 ?? null,
        deliveryCity: data.deliveryCity ?? projectAddress?.deliveryCity ?? null,
        deliveryState:
          data.deliveryState ?? projectAddress?.deliveryState ?? null,
        deliveryPostalCode:
          data.deliveryPostalCode ?? projectAddress?.deliveryPostalCode ?? null,
        deliveryCountry:
          data.deliveryCountry ?? projectAddress?.deliveryCountry ?? "India",
      },
    });
  });
};

export const getShipmentById = async (id: string, companyId: string) => {
  const shipment = await prisma.shipment.findFirst({
    where: { id, order: { companyId } },
    include: {
      order: {
        select: {
          id: true,
          factoryId: true,
          orderNumber: true,
          orderCode: true,
          customer: {
            select: {
              id: true,
              name: true,
            },
          },
          project: {
            select: {
              id: true,
              name: true,

              deliveryAddress: true,
              deliveryAddress2: true,
              deliveryCity: true,
              deliveryState: true,
              deliveryPostalCode: true,
              deliveryCountry: true,
            },
          },
        },
      },
      driver: true,
      packages: true,
    },
  });
  if (!shipment) return null;
  return {
    ...shipment,
    factoryId: shipment.order.factoryId,
    dispatchBlocker:
      shipment.status === "PENDING"
        ? await dispatchBlocker(prisma, id, shipment.orderId)
        : null,
  };
};

export const updateShipment = async (
  id: string,
  data: Prisma.ShipmentUncheckedUpdateInput,
  companyId: string,
) => {
  return prisma.$transaction(async (tx) => {
    const existingShipment = await tx.shipment.findFirst({
      where: { id, order: { companyId } },
      select: { id: true, orderId: true, status: true },
    });
    if (!existingShipment) throw new Error("Shipment not found");

    if (
      existingShipment.status !== "PENDING" &&
      (existingShipment.status === "DELIVERED" ||
        existingShipment.status === "CANCELLED" ||
        Object.keys(data).some((key) => key !== "status"))
    )
      throw new Error("Only pending shipments can be edited");
    const requestedStatus =
      typeof data.status === "string"
        ? (data.status as ShipmentStatus)
        : undefined;
    const statusChanged =
      requestedStatus !== undefined &&
      requestedStatus !== existingShipment.status;
    const nextOrderId =
      typeof data.orderId === "string"
        ? data.orderId
        : existingShipment.orderId;
    const orderChanged = nextOrderId !== existingShipment.orderId;

    if (statusChanged && orderChanged) {
      throw new Error("Change shipment order and status in separate updates");
    }

    let projectAddress = null;
    if (orderChanged) {
      if (existingShipment.status !== ShipmentStatus.PENDING) {
        throw new Error("Only pending shipments can be moved to another order");
      }
      const packageCount = await tx.package.count({
        where: { shipmentId: id },
      });
      if (packageCount > 0) {
        throw new Error(
          "Shipment with packages cannot be moved to another order",
        );
      }

      const order = await tx.order.findFirst({
        where: { id: nextOrderId, companyId },
        select: {
          id: true,
          project: {
            select: {
              deliveryAddress: true,
              deliveryAddress2: true,
              deliveryCity: true,
              deliveryState: true,
              deliveryPostalCode: true,
              deliveryCountry: true,
            },
          },
        },
      });
      if (!order) throw new Error("Order with this orderId does not exist");

      const otherShipment = await tx.shipment.findFirst({
        where: { orderId: nextOrderId, id: { not: id } },
        select: { id: true },
      });
      if (otherShipment) {
        throw new Error("An order can have only one shipment");
      }
      projectAddress = order.project;
    }

    if (typeof data.driverId === "string") {
      const driver = await tx.driver.findFirst({
        where: { id: data.driverId, companyId },
        select: { id: true },
      });
      if (!driver) throw new Error("Driver with this driverId does not exist");
    }

    const {
      status: _status,
      dispatchDate: _dispatchDate,
      deliveryDate: _deliveryDate,
      ...editableData
    } = data;
    const updateData: Prisma.ShipmentUncheckedUpdateInput = { ...editableData };

    if (orderChanged && projectAddress) {
      updateData.deliveryAddress =
        data.deliveryAddress ?? projectAddress.deliveryAddress ?? null;
      updateData.deliveryAddress2 =
        data.deliveryAddress2 ?? projectAddress.deliveryAddress2 ?? null;
      updateData.deliveryCity =
        data.deliveryCity ?? projectAddress.deliveryCity ?? null;
      updateData.deliveryState =
        data.deliveryState ?? projectAddress.deliveryState ?? null;
      updateData.deliveryPostalCode =
        data.deliveryPostalCode ?? projectAddress.deliveryPostalCode ?? null;
      updateData.deliveryCountry =
        data.deliveryCountry ?? projectAddress.deliveryCountry ?? "India";
    }

    const updateResult = await tx.shipment.updateMany({
      where: { id, status: existingShipment.status },
      data: updateData,
    });
    if (updateResult.count !== 1) {
      throw new Error("Shipment changed before the update could be applied");
    }

    if (statusChanged) {
      await transitionShipmentInTransaction(
        tx,
        id,
        companyId,
        requestedStatus!,
      );
    }

    return tx.shipment.findFirst({
      where: { id, order: { companyId } },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            orderCode: true,
            project: { select: { id: true, name: true } },
          },
        },
        driver: true,
        packages: true,
      },
    });
  });
};

export const deleteShipment = async (id: string, companyId: string) =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Shipment" WHERE id=${id} FOR UPDATE`;
    const shipment = await tx.shipment.findFirst({
      where: { id, order: { companyId } },
      select: { id: true, status: true },
    });
    if (!shipment) throw new Error("Shipment not found");

    if (shipment.status !== "PENDING" && shipment.status !== "CANCELLED")
      throw new Error("Cannot delete a dispatched shipment");
    const packageCount = await tx.package.count({
      where: {
        shipmentId: id,
      },
    });

    if (packageCount > 0) {
      throw new ShipmentHasPackagesError();
    }

    return tx.shipment.delete({
      where: { id },
    });
  });
export const assignPackageToShipment = async (
  shipmentId: string,
  packageId: string,
  companyId: string,
) =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Shipment" WHERE id=${shipmentId} FOR UPDATE`;
    const shipment = await tx.shipment.findFirst({
      where: { id: shipmentId, order: { companyId } },
    });

    if (!shipment) {
      throw new Error("Shipment not found");
    }

    if (shipment.status !== "PENDING") {
      throw new Error("Packages can only be assigned to a pending shipment");
    }

    const packageData = await tx.package.findFirst({
      where: { id: packageId, orderId: shipment.orderId },
    });

    if (!packageData) {
      throw new Error("Package not found");
    }

    if (packageData.orderId !== shipment.orderId) {
      throw new Error("Package does not belong to this shipment's order");
    }

    if (packageData.shipmentId) {
      throw new Error("Package is already assigned to a shipment");
    }

    return tx.package.update({
      where: {
        id: packageId,
      },
      data: {
        shipmentId,
      },
    });
  });

export const removePackageFromShipment = async (
  shipmentId: string,
  packageId: string,
  companyId: string,
) =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM "Shipment" WHERE id=${shipmentId} FOR UPDATE`;
    const shipment = await tx.shipment.findFirst({
      where: { id: shipmentId, order: { companyId } },
    });

    if (!shipment) {
      throw new Error("Shipment not found");
    }

    if (shipment.status !== "PENDING") {
      throw new Error("Packages can only be removed from a pending shipment");
    }

    const packageData = await tx.package.findFirst({
      where: {
        id: packageId,
        orderId: shipment.orderId,
        shipmentId,
      },
    });

    if (!packageData) {
      throw new Error("Package not found");
    }

    if (packageData.shipmentId !== shipmentId) {
      throw new Error("Package does not belong to this shipment");
    }

    return tx.package.update({
      where: {
        id: packageId,
      },
      data: {
        shipmentId: null,
      },
    });
  });

export const dispatchShipment = async (
  shipmentId: string,
  companyId: string,
) => {
  return prisma.$transaction((tx) =>
    transitionShipmentInTransaction(
      tx,
      shipmentId,
      companyId,
      ShipmentStatus.DISPATCHED,
    ),
  );
};

export const markShipmentInTransit = async (
  shipmentId: string,
  companyId: string,
) => {
  return prisma.$transaction((tx) =>
    transitionShipmentInTransaction(
      tx,
      shipmentId,
      companyId,
      ShipmentStatus.IN_TRANSIT,
    ),
  );
};

export const deliverShipment = async (
  shipmentId: string,
  companyId: string,
) => {
  return prisma.$transaction((tx) =>
    transitionShipmentInTransaction(
      tx,
      shipmentId,
      companyId,
      ShipmentStatus.DELIVERED,
    ),
  );
};
