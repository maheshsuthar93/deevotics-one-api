import { Prisma, UserRole } from "../../generated/client.js";
import { UserStatus } from "../../generated/browser.js";
import { prisma } from "../../config/prisma.js";
import { hashPassword } from "../auth/auth.service.js";

export class UserError extends Error {
  constructor(message: string, readonly statusCode: number) {
    super(message);
  }
}

type CreateUserData = {
  companyId: string;
  name: string;
  email: string;
  password: string;
  role: UserRole;
  status?: UserStatus;
};

type UpdateUserData = {
  name?: string;
  email?: string;
  password?: string;
  role?: UserRole;
  status?: UserStatus;
};

type AuthUserScope = { companyId: string; platform?: boolean };

export const getAllUsers = async (page: number, limit: number, authUser: AuthUserScope) => {
  const skip = (page - 1) * limit;
  const where = { companyId: authUser.companyId };
  const select = {
    id: true,
    name: true,
    email: true,
    role: true,
    status: true,
    companyId: true,
    company: true,
    createdAt: true,
    updatedAt: true,
  } satisfies Prisma.UserSelect;
  const now = new Date();
  const startOfMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const [total, statusCounts, newUsersThisMonth] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
    }),
    prisma.user.count({ where: { ...where, createdAt: { gte: startOfMonth } } }),
  ]);
  const countForStatus = (status: UserStatus) =>
    statusCounts.find((item) => item.status === status)?._count._all ?? 0;
  const users = await prisma.user.findMany({ where, skip, take: limit, orderBy: { createdAt: "desc" }, select });

  return {
    data: users,

    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
      hasPreviousPage: page > 1,
      analytics: {
        activeUsers: countForStatus(UserStatus.ACTIVE),
        inactiveUsers: countForStatus(UserStatus.INACTIVE),
        suspendedUsers: countForStatus(UserStatus.SUSPENDED),
        newUsersThisMonth,
      },
    },
  };
};

export const createUser = async (data: CreateUserData) => {
  const { companyId } = data;
  const company = await prisma.company.findUnique({ where: { id: companyId, isActive: true }, select: { id: true } });
  if (!company) throw new UserError("Company not found or inactive", 400);

  // Email must be unique
  const existingUser = await prisma.user.findUnique({
    where: {
      email: data.email,
    },
  });

  if (existingUser) {
    throw new UserError("A user with this email already exists", 409);
  }

  const passwordHash = await hashPassword(data.password);

  const createData: Prisma.UserCreateInput = {
    name: data.name,
    email: data.email,
    passwordHash,
    role: data.role,
    status: data.status,
    company: { connect: { id: companyId } },
  };

  return prisma.user.create({
    data: createData,

    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      companyId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
};

export const getUserById = async (id: string, authUser: AuthUserScope) => {
  return prisma.user.findFirst({
    where: { id, companyId: authUser.companyId },

    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      companyId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
};

export const updateUser = async (
  id: string,
  authUser: AuthUserScope,
  data: UpdateUserData,
) => {
  // Make sure user belongs to company
  const existingUser = await prisma.user.findFirst({
    where: { id, companyId: authUser.companyId },
  });

  if (!existingUser) {
    throw new UserError("User not found", 404);
  }
  if (!authUser.platform && existingUser.role === UserRole.ADMIN) {
    throw new UserError("Only platform administrators can manage admin accounts", 403);
  }

  // Check email uniqueness if email is changing
  if (data.email && data.email !== existingUser.email) {
    const emailExists = await prisma.user.findUnique({
      where: {
        email: data.email,
      },
    });

    if (emailExists) {
      throw new UserError("A user with this email already exists", 409);
    }
  }

  const updateData: Prisma.UserUpdateInput = {
    ...(data.name !== undefined && {
      name: data.name,
    }),

    ...(data.email !== undefined && {
      email: data.email,
    }),

    ...(data.role !== undefined && {
      role: data.role,
    }),

    ...(data.status !== undefined && {
      status: data.status,
    }),

    ...(data.password !== undefined && {
      passwordHash: await hashPassword(data.password),
    }),
  };

  return prisma.user.update({
    where: {
      id: existingUser.id, companyId: authUser.companyId,
    },

    data: updateData,

    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      companyId: true,
      createdAt: true,
      updatedAt: true,
    },
  });
};
