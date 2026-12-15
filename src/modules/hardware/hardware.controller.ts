import { StockError } from "../inventory-transaction/inventory-transaction.service.js";
import { Request, Response } from "express";
import * as service from "./hardware.service.js";

import { sendResponse, handleError } from "../../utils/apiResponse.js";

import {
  createHardwareSchema,
  updateHardwareSchema,
} from "./hardware.validation.js";

import { generateHardwareCode } from "../../utils/appUtil.js";

export const getHardwares = async (req: Request, res: Response) => {
  try {
    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );

    const warehouseId = req.query.warehouseId as string | undefined;
    const type = req.query.type as string | undefined;
    const search = (req.query.search as string | undefined)?.trim();

    const isActiveParam = req.query.isActive as string | undefined;

    let isActive: boolean | undefined;

    if (isActiveParam !== undefined) {
      isActive = isActiveParam === "true";
    }

    const result = await service.getHardwares({
      companyId,
      page,
      limit,
      warehouseId,
      type,
      isActive,
      search: search || undefined,
    });

    return sendResponse(
      res,
      200,
      "Hardwares fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    if (error instanceof StockError)
      return sendResponse(res, 400, error.message);
    return handleError(res, error);
  }
};

export const createHardware = async (req: Request, res: Response) => {
  try {
    const validatedData = createHardwareSchema.parse(req.body);
    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const hardwareCode = await generateHardwareCode(companyId);

    const hardware = await service.createHardware({
      ...validatedData,
      companyId,
      code: hardwareCode,
    });

    return sendResponse(
      res,
      201,
      "Hardware created and inventory updated successfully",
      hardware,
    );
  } catch (error) {
    if (error instanceof StockError)
      return sendResponse(res, 400, error.message);
    return handleError(res, error);
  }
};

export const getHardwareById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const companyId = (res.locals.authUser as { companyId: string }).companyId;

    const hardware = await service.getHardwareById(id as string, companyId);

    if (!hardware) {
      return sendResponse(res, 404, "Hardware not found");
    }

    return sendResponse(res, 200, "Hardware fetched successfully", hardware);
  } catch (error) {
    if (error instanceof StockError)
      return sendResponse(res, 400, error.message);
    return handleError(res, error);
  }
};

export const updateHardware = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const validatedData = updateHardwareSchema.parse(req.body);

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const hardware = await service.updateHardware(
      id as string,
      companyId,
      validatedData,
    );

    return sendResponse(res, 200, "Hardware updated successfully", hardware);
  } catch (error) {
    if (error instanceof StockError)
      return sendResponse(res, 400, error.message);
    return handleError(res, error);
  }
};

export const deleteHardware = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    await service.deleteHardware(id as string, companyId);

    return sendResponse(res, 200, "Hardware deactivated successfully");
  } catch (error) {
    if (error instanceof StockError)
      return sendResponse(res, 400, error.message);
    return handleError(res, error);
  }
};
export const getAvailableHardwareForPackaging = async (
  req: Request,
  res: Response,
) => {
  try {
    console.log("Fetching available hardware for packaging...");
    const { warehouseId } = req.params as { warehouseId?: string };

    if (!warehouseId) {
      return sendResponse(res, 400, "warehouseId is required");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const hardware = await service.getAvailableHardwareForPackaging(
      warehouseId,
      companyId,
    );

    return sendResponse(
      res,
      200,
      "Available hardware for packaging fetched successfully",
      hardware,
    );
  } catch (error) {
    return handleError(
      res,
      error,
      "Failed to fetch available hardware for packaging",
    );
  }
};
