import { Request, Response } from "express";
import { sendResponse, handleError } from "../../utils/apiResponse.js";

import * as service from "./warehouse.service.js";

import {
  createWarehouseSchema,
  updateWarehouseSchema,
} from "./warehouse.validation.js";

const authenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getWarehouses = async (req: Request, res: Response) => {
  try {
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);

    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );

    const companyId = authenticatedCompanyId(res);

    const factoryId = req.query.factoryId as string | undefined;

    const result = await service.getWarehouses(
      page,
      limit,
      companyId,
      factoryId,
    );

    return sendResponse(
      res,
      200,
      "Warehouses fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error, "Failed to fetch warehouses");
  }
};

export const createWarehouse = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      throw new Error("Request body cannot be empty");
    }

    const validatedData = createWarehouseSchema.parse(req.body);

    const warehouse = await service.createWarehouse({ ...validatedData, companyId: authenticatedCompanyId(res) });

    return sendResponse(res, 201, "Warehouse created successfully", warehouse);
  } catch (error) {
    return handleError(res, error, "Failed to create warehouse");
  }
};

export const getWarehouseById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = authenticatedCompanyId(res);

    const warehouse = await service.getWarehouseById(id, companyId);

    if (!warehouse) {
      return sendResponse(res, 404, "Warehouse not found");
    }

    return sendResponse(res, 200, "Warehouse fetched successfully", warehouse);
  } catch (error) {
    return handleError(res, error, "Failed to fetch warehouse");
  }
};

export const updateWarehouse = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      throw new Error("Request body cannot be empty");
    }

    const id = req.params.id as string;

    const companyId = authenticatedCompanyId(res);

    const validatedData = updateWarehouseSchema.parse(req.body);

    const warehouse = await service.updateWarehouse(
      id,
      companyId,
      validatedData,
    );

    return sendResponse(res, 200, "Warehouse updated successfully", warehouse);
  } catch (error) {
    return handleError(res, error, "Failed to update warehouse");
  }
};

export const deleteWarehouse = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = authenticatedCompanyId(res);

    await service.deleteWarehouse(id, companyId);

    return sendResponse(res, 200, "Warehouse deleted successfully");
  } catch (error) {
    return handleError(res, error, "Failed to delete warehouse");
  }
};
