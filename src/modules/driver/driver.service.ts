import { Prisma, VehicleType } from "../../generated/client.js";
import { prisma } from "../../config/prisma.js";

type CreateDriverData = {
  companyId: string;
  name: string;
  phone: string;
  email?: string;
  licenseNo: string;
  vehicleNumber: string;
  vehicleType: VehicleType;
  status?: Prisma.DriverCreateInput["status"];
};

type UpdateDriverData = {
  name?: string;
  phone?: string;
  email?: string;
  licenseNo?: string;
  vehicleNumber?: string;
  vehicleType?: VehicleType;
  status?: Prisma.DriverUpdateInput["status"];
};

export const getDrivers = async (companyId: string, page: number, limit: number, search?: string) => {
  const where: Prisma.DriverWhereInput = {
    companyId,
    ...(search ? { OR: [
      { name: { contains: search, mode: "insensitive" } },
      { phone: { contains: search, mode: "insensitive" } },
      { licenseNo: { contains: search, mode: "insensitive" } },
      { vehicleNumber: { contains: search, mode: "insensitive" } },
    ] } : {}),
  };
  const [data, total] = await Promise.all([
    prisma.driver.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * limit, take: limit }),
    prisma.driver.count({ where }),
  ]);
  return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } };
};

export const createDriver = async (data: CreateDriverData) => {
  // Company must exist
  const company = await prisma.company.findUnique({
    where: {
      id: data.companyId,
    },
  });

  if (!company) {
    throw new Error("Company not found");
  }

  // License number must be unique
  const existingLicense = await prisma.driver.findFirst({
    where: {
      companyId: data.companyId,
      licenseNo: data.licenseNo,
    },
  });

  if (existingLicense) {
    throw new Error("A driver with this license number already exists");
  }

  // Vehicle number must be unique
  const existingVehicle = await prisma.driver.findFirst({
    where: {
      companyId: data.companyId,
      vehicleNumber: data.vehicleNumber,
    },
  });

  if (existingVehicle) {
    throw new Error("A driver with this vehicle number already exists");
  }

  return prisma.driver.create({
    data: {
      name: data.name,
      phone: data.phone,
      email: data.email,
      licenseNo: data.licenseNo,
      vehicleNumber: data.vehicleNumber,
      vehicleType: data.vehicleType,
      status: data.status,

      company: {
        connect: {
          id: data.companyId,
        },
      },
    },
  });
};

export const getDriverById = async (id: string, companyId: string) => {
  return prisma.driver.findFirst({
    where: {
      id,
      companyId,
    },
  });
};

export const updateDriver = async (
  id: string,
  companyId: string,
  data: UpdateDriverData,
) => {
  const driver = await prisma.driver.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!driver) {
    throw new Error("Driver not found");
  }

  if (data.licenseNo && data.licenseNo !== driver.licenseNo) {
    const existingLicense = await prisma.driver.findFirst({
      where: {
        companyId,
        licenseNo: data.licenseNo,
        NOT: {
          id,
        },
      },
    });

    if (existingLicense) {
      throw new Error("A driver with this license number already exists");
    }
  }

  if (data.vehicleNumber && data.vehicleNumber !== driver.vehicleNumber) {
    const existingVehicle = await prisma.driver.findFirst({
      where: {
        companyId,
        vehicleNumber: data.vehicleNumber,
        NOT: {
          id,
        },
      },
    });

    if (existingVehicle) {
      throw new Error("A driver with this vehicle number already exists");
    }
  }

  return prisma.driver.update({
    where: {
      id,
    },
    data,
  });
};

export const deleteDriver = async (id: string, companyId: string) => {
  const driver = await prisma.driver.findFirst({
    where: {
      id,
      companyId,
    },
  });

  if (!driver) {
    throw new Error("Driver not found");
  }

  return prisma.driver.delete({
    where: {
      id,
    },
  });
};
