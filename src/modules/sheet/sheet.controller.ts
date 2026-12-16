import { Request, Response } from "express";
import * as service from "./sheet.service.js";
import {
  createFullSheetSchema,
  registerOffcutsSchema,
  createOffcutSheetSchema,
  sheetActionSchema,
  transferSheetSchema,
} from "./sheet.validation.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { z } from "zod";

const authenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

const handleError = (
  res: Response,
  error: unknown,
  defaultMessage = "Internal server error",
) => {
  if (error instanceof z.ZodError) {
    return sendResponse(
      res,
      400,
      error.issues[0]?.message ?? "Validation error",
    );
  }

  if (error instanceof Error) {
    const message = error.message;

    const clientErrors = [
      "Material not found",
      "Warehouse not found",
      "Destination warehouse not found",
      "Parent sheet not found",
      "Sheet not found",
      "Inventory balance not found",
      "Source inventory balance not found",
      "Insufficient inventory",
      "Only available sheets can be reserved",
      "Only reserved sheets can be released",
      "Only reserved sheets can start production",
      "Only sheets in production can be consumed",
      "Only available sheets can be transferred",
      "Only sheets in production can be scrapped",
      "Sheet cannot be scrapped in its current state",
      "Invalid reserved inventory balance",
      "Offcut dimensions cannot exceed parent sheet dimensions",
      "Offcut can only be created from a sheet in production",
      "Sheet is already in this warehouse",
    ];

    if (error instanceof service.StockError || clientErrors.includes(message)) {
      return sendResponse(res, 400, message);
    }

    console.error(error);
  } else {
    console.error(error);
  }

  return sendResponse(res, 500, defaultMessage);
};

/**
 * GET /sheets
 */
export const getSheets = async (req: Request, res: Response) => {
  try {
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );
    const search = (req.query.search as string | undefined)?.trim();
    const result = await service.getSheets(
      authenticatedCompanyId(res),
      page,
      limit,
      search || undefined,
      z.string().uuid().optional().parse(req.query.warehouseId),
      z.enum(["FULL", "OFFCUT"]).optional().parse(req.query.type),
    );
    return sendResponse(
      res,
      200,
      "Sheets fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * GET /sheets/:id
 */
export const getSheetById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendResponse(res, 400, "Sheet id is required");
    }

    const sheet = await service.getSheetById(
      id as string,
      authenticatedCompanyId(res),
    );

    if (!sheet) {
      return sendResponse(res, 404, "Sheet not found");
    }

    return sendResponse(res, 200, "Sheet fetched successfully", sheet);
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/full
 */
export const createFullSheet = async (req: Request, res: Response) => {
  try {
    const validatedData = createFullSheetSchema.parse(req.body);

    const result = await service.createFullSheets(
      validatedData,
      authenticatedCompanyId(res),
    );

    return sendResponse(res, 201, "Full sheet(s) created successfully", result);
  } catch (error) {
    return handleError(res, error);
  }
};

export const registerOffcuts = async (req: Request, res: Response) => {
  try {
    const data = registerOffcutsSchema.parse(req.body);
    const result = await service.registerOffcuts(data, authenticatedCompanyId(res));
    return sendResponse(res, 201, "Offcuts registered successfully", result);
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/offcut
 */
export const createOffcutSheet = async (req: Request, res: Response) => {
  try {
    const validatedData = createOffcutSheetSchema.parse(req.body);

    const sheet = await service.createOffcutSheet(
      validatedData,
      authenticatedCompanyId(res),
    );

    return sendResponse(res, 201, "Offcut sheet created successfully", sheet);
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/:id/reserve
 */
export const reserveSheet = async (req: Request, res: Response) => {
  try {
    const validatedData = sheetActionSchema.parse(req.body ?? {});

    const sheet = await service.reserveSheet(
      req.params.id as string,
      authenticatedCompanyId(res),
      validatedData,
    );

    return sendResponse(res, 200, "Sheet reserved successfully", sheet);
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/:id/release
 */
export const releaseSheet = async (req: Request, res: Response) => {
  try {
    const validatedData = sheetActionSchema.parse(req.body ?? {});

    const sheet = await service.releaseSheet(
      req.params.id as string,
      authenticatedCompanyId(res),
      validatedData,
    );

    return sendResponse(res, 200, "Sheet released successfully", sheet);
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/:id/start-production
 */
export const startProduction = async (req: Request, res: Response) => {
  try {
    const sheet = await service.startProduction(
      req.params.id as string,
      authenticatedCompanyId(res),
    );

    return sendResponse(
      res,
      200,
      "Sheet moved to production successfully",
      sheet,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/:id/consume
 */
export const consumeSheet = async (req: Request, res: Response) => {
  try {
    const validatedData = sheetActionSchema.parse(req.body ?? {});

    const sheet = await service.consumeSheet(
      req.params.id as string,
      authenticatedCompanyId(res),
      validatedData,
    );

    return sendResponse(res, 200, "Sheet consumed successfully", sheet);
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/:id/scrap
 */
export const scrapSheet = async (req: Request, res: Response) => {
  try {
    const validatedData = sheetActionSchema.parse(req.body ?? {});

    const sheet = await service.scrapSheet(
      req.params.id as string,
      authenticatedCompanyId(res),
      validatedData,
    );

    return sendResponse(res, 200, "Sheet scrapped successfully", sheet);
  } catch (error) {
    return handleError(res, error);
  }
};

/**
 * POST /sheets/:id/transfer
 */
export const transferSheet = async (req: Request, res: Response) => {
  try {
    const validatedData = transferSheetSchema.parse(req.body);

    const result = await service.transferSheet(
      req.params.id as string,
      authenticatedCompanyId(res),
      validatedData,
    );

    return sendResponse(res, 200, "Sheet transferred successfully", result);
  } catch (error) {
    return handleError(res, error);
  }
};
