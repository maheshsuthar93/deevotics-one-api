import { Request, Response } from "express";

import * as service from "./driver.service.js";

import { sendResponse, handleError } from "../../utils/apiResponse.js";

import { createDriverSchema, updateDriverSchema } from "./driver.validation.js";

const authenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getDrivers = async (req: Request, res: Response) => {
  try {
    const companyId = authenticatedCompanyId(res);

    const page = Math.max(parseInt(req.query.page as string) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 20, 1), 100);
    const search = (req.query.search as string | undefined)?.trim();
    const result = await service.getDrivers(companyId, page, limit, search || undefined);
    return sendResponse(res, 200, "Drivers fetched successfully", result.data, result.pagination);
  } catch (error) {
    return handleError(res, error, "Failed to fetch drivers");
  }
};

export const createDriver = async (req: Request, res: Response) => {
  try {
    const validatedData = createDriverSchema.parse(req.body);

    const driver = await service.createDriver({ ...validatedData, companyId: authenticatedCompanyId(res) });

    return sendResponse(res, 201, "Driver created successfully", driver);
  } catch (error) {
    return handleError(res, error, "Failed to create driver");
  }
};

export const getDriverById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = authenticatedCompanyId(res);

    const driver = await service.getDriverById(id, companyId);

    if (!driver) {
      return sendResponse(res, 404, "Driver not found");
    }

    return sendResponse(res, 200, "Driver fetched successfully", driver);
  } catch (error) {
    return handleError(res, error, "Failed to fetch driver");
  }
};

export const updateDriver = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    if (!id) {
      throw new Error("Driver ID is required");
    }

    const companyId = authenticatedCompanyId(res);

    const validatedData = updateDriverSchema.parse(req.body);

    const updatedDriver = await service.updateDriver(
      id,
      companyId,
      validatedData,
    );

    return sendResponse(res, 200, "Driver updated successfully", updatedDriver);
  } catch (error) {
    return handleError(res, error, "Failed to update driver");
  }
};

export const deleteDriver = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = authenticatedCompanyId(res);

    await service.deleteDriver(id, companyId);

    return sendResponse(res, 200, "Driver deleted successfully");
  } catch (error) {
    return handleError(res, error, "Failed to delete driver");
  }
};
