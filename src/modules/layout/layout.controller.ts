import { Request, Response } from "express";
import * as service from "./layout.service.js";
import { createLayoutSchema, updateLayoutSchema } from "./layout.validation.js";
import { handleError, sendResponse } from "../../utils/apiResponse.js";

export const getLayout = async (_req: Request, res: Response) => {
  try {
    const layouts = await service.getLayout();
    return sendResponse(res, 200, "Layouts fetched successfully", layouts);
  } catch (error) {
    return handleError(res, error, "Failed to fetch layouts");
  }
};

export const createLayout = async (req: Request, res: Response) => {
  try {
    const data = createLayoutSchema.parse(req.body);
    const layout = await service.createLayout(data);
    return sendResponse(res, 201, "Layout created successfully", layout);
  } catch (error) {
    return handleError(res, error, "Failed to create layout");
  }
};

export const getLayoutById = async (req: Request, res: Response) => {
  try {
    const layout = await service.getLayoutById(req.params.id as string);
    if (!layout) return sendResponse(res, 404, "Layout not found");
    return sendResponse(res, 200, "Layout fetched successfully", layout);
  } catch (error) {
    return handleError(res, error, "Failed to fetch layout");
  }
};

export const updateLayout = async (req: Request, res: Response) => {
  try {
    const data = updateLayoutSchema.parse(req.body);
    const existingLayout = await service.getLayoutById(req.params.id as string);
    if (!existingLayout) return sendResponse(res, 404, "Layout not found");

    const layout = await service.updateLayout(req.params.id as string, data);
    return sendResponse(res, 200, "Layout updated successfully", layout);
  } catch (error) {
    return handleError(res, error, "Failed to update layout");
  }
};

export const deleteLayout = async (req: Request, res: Response) => {
  try {
    const layout = await service.deleteLayout(req.params.id as string);
    if (!layout) return sendResponse(res, 404, "Layout not found");
    return sendResponse(res, 200, "Layout deleted successfully", layout);
  } catch (error) {
    return handleError(res, error, "Failed to delete layout");
  }
};

export const generateLayout = async (req: Request, res: Response) => {
  try {
    const optimization = await service.generateLayout(
      req.params.id as string,
      res.locals.authUser.companyId,
    );
    return sendResponse(
      res,
      201,
      "Optimization layouts generated successfully",
      optimization,
    );
  } catch (error) {
    return handleError(res, error, "Failed to generate optimization layouts");
  }
};
