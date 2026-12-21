import { Prisma, ProjectStatus } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";

type CreateProjectData = {
  customerId: string;

  name: string;
  description?: string | null;
  status?: ProjectStatus;

  startDate?: string | null;
  expectedEndDate?: string | null;

  deliveryAddress?: string | null;
  deliveryAddress2?: string | null;
  deliveryCity?: string | null;
  deliveryState?: string | null;
  deliveryPostalCode?: string | null;
  deliveryCountry?: string | null;

  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
};

type UpdateProjectData = {
  name?: string;
  description?: string | null;
  status?: ProjectStatus;

  startDate?: string | null;
  expectedEndDate?: string | null;
  actualEndDate?: string | null;

  deliveryAddress?: string | null;
  deliveryAddress2?: string | null;
  deliveryCity?: string | null;
  deliveryState?: string | null;
  deliveryPostalCode?: string | null;
  deliveryCountry?: string | null;

  contactName?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
};

export const getProjects = async (
  page: number,
  limit: number,
  companyId: string,
  customerId?: string,
  includeOrders = true,
) => {
  const skip = (page - 1) * limit;

  const where: Prisma.ProjectWhereInput = {
    companyId,
    ...(customerId && { customerId }),
  };

  const [projects, total] = await Promise.all([
    prisma.project.findMany({
      where,
      skip,
      take: limit,

      orderBy: {
        createdAt: "desc",
      },

      include: {
        customer: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
          },
        },

        _count: {
          select: {
            orders: includeOrders ? true : { where: { id: { in: [] } } },
          },
        },
      },
    }),

    prisma.project.count({
      where,
    }),
  ]);

  return {
    data: projects,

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

export const getProjectDropdownOptions = async (companyId: string) => {
  const where: Prisma.ProjectWhereInput = {
    companyId,
  };

  const projects = await prisma.project.findMany({
    where,
    orderBy: {
      createdAt: "desc",
    },
    select: {
      id: true,
      name: true,
    },
  });

  return {
    data: projects,
  };
};
export const getProjectAnalytics = async (companyId: string) => {
  const where: Prisma.ProjectWhereInput = {
    companyId,
  };

  const [total, active, completed] = await Promise.all([
    prisma.project.count({
      where,
    }),

    prisma.project.count({
      where: {
        ...where,
        status: ProjectStatus.IN_PROGRESS,
      },
    }),

    prisma.project.count({
      where: {
        ...where,
        status: ProjectStatus.COMPLETED,
      },
    }),
  ]);

  return {
    total,
    active,
    completed,
  };
};

export const createProject = async (
  data: CreateProjectData,
  companyId: string,
) => {
  /*
   * Customer is the parent resource.
   *
   * We get the company through the customer.
   */
  const customer = await prisma.customer.findFirst({
    where: {
      id: data.customerId,
      companyId,
    },

    select: {
      id: true,
      companyId: true,
    },
  });

  if (!customer) {
    throw new Error("Customer not found");
  }

  /*
   * Prepare dates.
   */
  const startDate = data.startDate
    ? new Date(data.startDate)
    : data.startDate === null
      ? null
      : undefined;

  const expectedEndDate = data.expectedEndDate
    ? new Date(data.expectedEndDate)
    : data.expectedEndDate === null
      ? null
      : undefined;

  return prisma.project.create({
    data: {
      name: data.name,
      description: data.description,
      status: data.status,

      startDate,
      expectedEndDate,

      deliveryAddress: data.deliveryAddress,
      deliveryAddress2: data.deliveryAddress2,
      deliveryCity: data.deliveryCity,
      deliveryState: data.deliveryState,
      deliveryPostalCode: data.deliveryPostalCode,
      deliveryCountry: data.deliveryCountry,

      contactName: data.contactName,
      contactPhone: data.contactPhone,
      contactEmail: data.contactEmail,

      company: {
        connect: {
          id: companyId,
        },
      },

      customer: {
        connect: {
          id: customer.id,
        },
      },
    },

    include: {
      customer: {
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
        },
      },
    },
  });
};

export const getProjectById = async (id: string, companyId: string, includeOrders = true) => {
  return prisma.project.findFirst({
    where: {
      id,
      companyId,
    },

    include: {
      customer: {
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
        },
      },

      _count: {
        select: {
          orders: includeOrders ? true : { where: { id: { in: [] } } },
        },
      },
    },
  });
};

export const updateProject = async (
  id: string,
  companyId: string,
  data: UpdateProjectData,
) => {
  const project = await prisma.project.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!project) {
    throw new Error("Project not found");
  }

  const updateData: Prisma.ProjectUpdateInput = {
    ...(data.name !== undefined && {
      name: data.name,
    }),

    ...(data.description !== undefined && {
      description: data.description,
    }),

    ...(data.status !== undefined && {
      status: data.status,
    }),

    ...(data.startDate !== undefined && {
      startDate: data.startDate === null ? null : new Date(data.startDate),
    }),

    ...(data.expectedEndDate !== undefined && {
      expectedEndDate:
        data.expectedEndDate === null ? null : new Date(data.expectedEndDate),
    }),

    ...(data.actualEndDate !== undefined && {
      actualEndDate:
        data.actualEndDate === null ? null : new Date(data.actualEndDate),
    }),

    ...(data.deliveryAddress !== undefined && {
      deliveryAddress: data.deliveryAddress,
    }),
    ...(data.deliveryAddress2 !== undefined && {
      deliveryAddress2: data.deliveryAddress2,
    }),
    ...(data.deliveryCity !== undefined && { deliveryCity: data.deliveryCity }),
    ...(data.deliveryState !== undefined && {
      deliveryState: data.deliveryState,
    }),
    ...(data.deliveryPostalCode !== undefined && {
      deliveryPostalCode: data.deliveryPostalCode,
    }),
    ...(data.deliveryCountry !== undefined && {
      deliveryCountry: data.deliveryCountry,
    }),

    ...(data.contactName !== undefined && {
      contactName: data.contactName,
    }),

    ...(data.contactPhone !== undefined && {
      contactPhone: data.contactPhone,
    }),

    ...(data.contactEmail !== undefined && {
      contactEmail: data.contactEmail,
    }),
  };

  return prisma.project.update({
    where: {
      id,
    },

    data: updateData,

    include: {
      customer: {
        select: {
          id: true,
          name: true,
          phone: true,
          email: true,
        },
      },
    },
  });
};

export const deleteProject = async (id: string, companyId: string) => {
  const project = await prisma.project.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!project) {
    throw new Error("Project not found");
  }

  return prisma.project.delete({
    where: {
      id,
    },
  });
};
