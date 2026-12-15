import { Prisma } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";

export const getWarehouses = async (
  page: number,
  limit: number,
  companyId: string,
  factoryId?: string,
) => {
  const skip = (page - 1) * limit;

  const where: Prisma.WarehouseWhereInput = {
    companyId,
    ...(factoryId && { factoryId }),
  };

  const [warehouses, total] = await Promise.all([
    prisma.warehouse.findMany({
      where,
      skip,
      take: limit,
      orderBy: {
        createdAt: "desc",
      },
      include: {
        factory: {
          select: {
            id: true,
            name: true,
            code: true,
          },
        },
        _count: {
          select: {
            inventory: true,
            sheets: true,
          },
        },
      },
    }),

    prisma.warehouse.count({
      where,
    }),
  ]);

  return {
    data: warehouses,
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

export const createWarehouse = async (data: {
  companyId: string;
  factoryId: string;
  name: string;
  location?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
}) => {
  // 1. Check company
  const company = await prisma.company.findUnique({
    where: {
      id: data.companyId,
    },
  });

  if (!company) {
    throw new Error("Company not found");
  }

  // 2. Check factory and company relationship
  const factory = await prisma.factory.findFirst({
    where: {
      id: data.factoryId,
      companyId: data.companyId,
    },
  });

  if (!factory) {
    throw new Error("Factory not found or does not belong to this company");
  }

  // 3. Create warehouse
  return prisma.warehouse.create({
    data: {
      name: data.name,
      location: data.location,
      contactName: data.contactName,
      contactPhone: data.contactPhone,
      contactEmail: data.contactEmail,

      company: {
        connect: {
          id: data.companyId,
        },
      },

      factory: {
        connect: {
          id: data.factoryId,
        },
      },
    },

    include: {
      factory: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
    },
  });
};

export const getWarehouseById = async (id: string, companyId: string) => {
  return prisma.warehouse.findFirst({
    where: {
      id,
      companyId,
    },

    include: {
      factory: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },

      _count: {
        select: {
          inventory: true,
          sheets: true,
        },
      },
    },
  });
};

export const updateWarehouse = async (
  id: string,
  companyId: string,
  data: {
    factoryId?: string;
    name?: string;
    location?: string;
    status?: Prisma.WarehouseUpdateInput["status"];
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
  },
) => {
  // 1. Check warehouse belongs to company
  const warehouse = await prisma.warehouse.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!warehouse) {
    throw new Error("Warehouse not found");
  }

  if (
    data.factoryId &&
    data.factoryId !== warehouse.factoryId &&
    (await prisma.warehouse.count({
      where: {
        id,
        companyId,
        OR: [
          { inventory: { some: {} } },
          { transactions: { some: {} } },
          { sheets: { some: {} } },
        ],
      },
    }))
  ) {
    throw new Error(
      "Cannot change factory for a warehouse with inventory history",
    );
  }
  // 2. If factory is changing, validate it
  if (data.factoryId) {
    const factory = await prisma.factory.findFirst({
      where: {
        id: data.factoryId,
        companyId,
      },
    });

    if (!factory) {
      throw new Error("Factory not found or does not belong to this company");
    }
  }

  const { factoryId, ...warehouseData } = data;

  return prisma.warehouse.update({
    where: {
      id,
    },

    data: {
      ...warehouseData,

      ...(factoryId && {
        factory: {
          connect: {
            id: factoryId,
          },
        },
      }),
    },

    include: {
      factory: {
        select: {
          id: true,
          name: true,
          code: true,
        },
      },
    },
  });
};

export const deleteWarehouse = async (id: string, companyId: string) => {
  // 1. Check ownership
  const warehouse = await prisma.warehouse.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!warehouse) {
    throw new Error("Warehouse not found");
  }

  // 2. Delete
  return prisma.warehouse.delete({
    where: {
      id,
    },
  });
};
