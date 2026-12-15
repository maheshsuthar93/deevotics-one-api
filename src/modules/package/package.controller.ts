import { StockError } from "../inventory-transaction/inventory-transaction.service.js";
import { Request, Response } from "express";
import { ZodError } from "zod";
import * as service from "./package.service.js";
import {
  addPackageHardwareSchema,
  createPackageSchema,
  loadPackageSchema,
  updatePackageHardwareSchema,
  updatePackageSchema,
} from "./package.validation.js";
import { sendResponse } from "../../utils/apiResponse.js";

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Internal server error";
const statusForError = (error: unknown) => {
  if (error instanceof StockError) return 400;
  const message = errorMessage(error);
  if (/not found/i.test(message)) return 404;
  if (
    /already|duplicate|only packages|only packed|cannot|must contain|remove package contents|does not belong|inactive|insufficient|unable to deduct|deleted|do not belong/i.test(
      message,
    )
  )
    return 400;
  return 500;
};
const handleError = (res: Response, error: unknown, fallback: string) => {
  if (error instanceof ZodError)
    return sendResponse(
      res,
      400,
      error.issues[0]?.message ?? "Validation error",
    );
  if (error instanceof StockError) return 400;
  const message = errorMessage(error);
  return sendResponse(res, statusForError(error), message || fallback);
};

export const getPackages = async (req: Request, res: Response) => {
  try {
    const orderId =
      typeof req.query.orderId === "string" ? req.query.orderId : undefined;
    const shipmentId =
      typeof req.query.shipmentId === "string"
        ? req.query.shipmentId
        : undefined;
    return sendResponse(
      res,
      200,
      "Packages fetched successfully",
      await service.getPackages(res.locals.authUser.companyId, {
        orderId,
        shipmentId,
      }),
    );
  } catch (error) {
    return handleError(res, error, "Unable to fetch packages");
  }
};

export const getPackageById = async (req: Request, res: Response) => {
  try {
    const pkg = await service.getPackageById(req.params.id as string);
    if (!pkg) return sendResponse(res, 404, "Package not found");
    return sendResponse(res, 200, "Package fetched successfully", pkg);
  } catch (error) {
    return handleError(res, error, "Unable to fetch package");
  }
};

export const createPackage = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0)
      return sendResponse(res, 400, "Request body cannot be empty");
    const data = createPackageSchema.parse(req.body);
    const pkg = await service.createPackage(
      data,
      res.locals.authUser.companyId,
    );
    return sendResponse(res, 201, "Package created successfully", pkg);
  } catch (error) {
    return handleError(res, error, "Unable to create package");
  }
};

export const updatePackage = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0)
      return sendResponse(res, 400, "Request body cannot be empty");
    const data = updatePackageSchema.parse(req.body);
    const pkg = await service.updatePackage(req.params.id as string, data);
    return sendResponse(res, 200, "Package updated successfully", pkg);
  } catch (error) {
    return handleError(res, error, "Unable to update package");
  }
};

export const deletePackage = async (req: Request, res: Response) => {
  try {
    await service.deletePackage(req.params.id as string);
    return sendResponse(res, 200, "Package deleted successfully");
  } catch (error) {
    return handleError(res, error, "Unable to delete package");
  }
};

export const addPackageHardware = async (req: Request, res: Response) => {
  try {
    const data = addPackageHardwareSchema.parse(req.body);
    const item = await service.addPackageHardware(
      req.params.id as string,
      data.hardwareId,
      data.quantity,
      data.warehouseId,
    );
    return sendResponse(
      res,
      201,
      "Hardware added to package successfully",
      item,
    );
  } catch (error) {
    return handleError(res, error, "Unable to add hardware to package");
  }
};

export const updatePackageHardware = async (req: Request, res: Response) => {
  try {
    const data = updatePackageHardwareSchema.parse(req.body);
    const item = await service.updatePackageHardware(
      req.params.id as string,
      req.params.hardwareId as string,
      data.quantity,
      data.warehouseId,
    );
    return sendResponse(
      res,
      200,
      "Package hardware updated successfully",
      item,
    );
  } catch (error) {
    return handleError(res, error, "Unable to update package hardware");
  }
};

export const removePackageHardware = async (req: Request, res: Response) => {
  try {
    await service.removePackageHardware(
      req.params.id as string,
      req.params.hardwareId as string,
      typeof req.query.warehouseId === "string"
        ? req.query.warehouseId
        : undefined,
    );
    return sendResponse(res, 200, "Hardware removed from package successfully");
  } catch (error) {
    return handleError(res, error, "Unable to remove package hardware");
  }
};

export const packPackage = async (req: Request, res: Response) => {
  try {
    return sendResponse(
      res,
      200,
      "Package packed successfully",
      await service.packPackage(req.params.id as string),
    );
  } catch (error) {
    return handleError(res, error, "Unable to pack package");
  }
};

export const loadPackage = async (req: Request, res: Response) => {
  try {
    const data = loadPackageSchema.parse(req.body);
    const pkg = await service.loadPackage(
      req.params.id as string,
      data.warehouseId,
    );
    return sendResponse(res, 200, "Package loaded successfully", pkg);
  } catch (error) {
    return handleError(res, error, "Unable to load package");
  }
};
