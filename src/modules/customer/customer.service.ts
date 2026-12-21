import { Prisma } from "../../generated/client.js";
import { CustomerStatus } from "../../generated/browser.js";
import { prisma } from "../../config/prisma.js";

type CreateCustomerData = {
  companyId: string;

  name: string;
  phone?: string;
  email?: string;
  address?: string;

  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
};

type UpdateCustomerData = {
  name?: string;
  phone?: string;
  email?: string;
  address?: string;

  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
};

export const getCustomers = async (
  page: number = 1,
  limit: number = 20,
  companyId: string,
  includeOrders = true,
) => {
  const skip = (page - 1) * limit;

  const where: Prisma.CustomerWhereInput = {
    companyId,
  };

  const [customers, total] = await Promise.all([
    prisma.customer.findMany({
      where,
      skip,
      take: limit,

      orderBy: {
        createdAt: "desc",
      },

      include: {
        _count: {
          select: {
            projects: true,
            orders: includeOrders ? true : { where: { id: { in: [] } } },
          },
        },
      },
    }),

    prisma.customer.count({
      where,
    }),
  ]);

  return {
    data: customers,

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

export const getCustomerDropdownOptions = async (companyId: string) => {
  const customers = await prisma.customer.findMany({
    where: {
      companyId,
    },
    orderBy: {
      createdAt: "desc",
    },
    select: {
      id: true,
      name: true,
    },
  });

  return {
    data: customers,
  };
};

export const getCustomerAnalytics = async (companyId: string) => {
  const where: Prisma.CustomerWhereInput = {
    companyId,
  };

  const [total, active, inActive] = await Promise.all([
    prisma.customer.count({
      where,
    }),

    prisma.customer.count({
      where: {
        ...where,
        status: CustomerStatus.ACTIVE,
      },
    }),

    prisma.customer.count({
      where: {
        ...where,
        status: CustomerStatus.INACTIVE,
      },
    }),
  ]);

  return {
    total,
    active,
    inActive,
  };
};

export const createCustomer = async (data: CreateCustomerData) => {
  // Company must exist
  const company = await prisma.company.findUnique({
    where: {
      id: data.companyId,
    },
  });

  if (!company) {
    throw new Error("Company not found");
  }

  return prisma.customer.create({
    data: {
      name: data.name,
      phone: data.phone,
      email: data.email,
      address: data.address,
      contactName: data.contactName,
      contactPhone: data.contactPhone,
      contactEmail: data.contactEmail,

      company: {
        connect: {
          id: data.companyId,
        },
      },
    },
  });
};

export const getCustomerById = async (id: string, companyId: string, includeOrders = true) => {
  return prisma.customer.findFirst({
    where: {
      id,
      companyId,
    },

    include: {
      _count: {
        select: {
          projects: true,
          orders: includeOrders ? true : { where: { id: { in: [] } } },
        },
      },
    },
  });
};

export const updateCustomer = async (
  id: string,
  companyId: string,
  data: UpdateCustomerData,
) => {
  const customer = await prisma.customer.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!customer) {
    throw new Error("Customer not found");
  }

  return prisma.customer.update({
    where: {
      id,
    },

    data,
  });
};

export const deleteCustomer = async (id: string, companyId: string) => {
  const customer = await prisma.customer.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!customer) {
    throw new Error("Customer not found");
  }

  return prisma.customer.delete({
    where: {
      id,
    },
  });
};
