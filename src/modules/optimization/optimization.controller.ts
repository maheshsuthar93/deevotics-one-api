import { Request, Response } from "express";
import * as service from "./optimization.service.js";
import { log } from "console";
import { sendResponse } from "../../utils/apiResponse.js";
import {
  createOptimizationSchema,
  classifyRemainingAreaSchema,
} from "./optimization.validation.js";
import { z } from "zod";

export const createOptimization = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const { orderId } = createOptimizationSchema.parse(req.body);

    const optimization = await service.createOptimization(
      orderId,
      res.locals.authUser.companyId,
    );

    return sendResponse(
      res,
      201,
      "Optimization created successfully",
      optimization,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Invalid request",
      );
    }

    if (error instanceof Error) {
      switch (error.message) {
        case "Invalid material or part thickness":
          return sendResponse(res, 400, error.message);
        case "ORDER_NOT_FOUND":
          return sendResponse(res, 404, "Order not found");

        case "NO_PIECES_AVAILABLE_FOR_OPTIMIZATION":
          return sendResponse(res, 400, "No pieces available for optimization");

        case "NO_PIECES_WITH_VALID_MATERIAL":
          return sendResponse(res, 400, "No pieces with valid material found");
      }
    }

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getOptimizationById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const optimization = await service.getOptimizationById(id);
    if (!optimization) {
      return sendResponse(res, 404, "Optimization not found");
    }
    sendResponse(res, 200, "Optimization fetched successfully", optimization);
  } catch (error) {
    log("Error fetching optimization:", error);
    sendResponse(res, 500, "Internal server error");
  }
};

export const getMaterialGroupsByOptimizationId = async (
  req: Request,
  res: Response,
) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const optimizationId = req.params.optimizationId as string;
  const result = await service.getMaterialGroupsByOptimizationId(
    optimizationId,
    page,
    limit,
  );

  sendResponse(
    res,
    200,
    "Material groups fetched successfully",
    result.data,
    result.pagination,
  );
};

export const classifyRemainingArea = async (req: Request, res: Response) => {
  try {
    const remainingAreaId = req.params.remainingAreaId as string;
    const { status } = classifyRemainingAreaSchema.parse(req.body);

    const result = await service.classifyRemainingArea(
      remainingAreaId,
      status,
      res.locals.authUser.companyId,
    );

    return sendResponse(
      res,
      200,
      status === "OFFCUT"
        ? "Remaining area saved as offcut"
        : "Remaining area marked as scrap",
      result,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Invalid request",
      );
    }

    if (error instanceof Error) {
      switch (error.message) {
        case "Invalid or overlapping remaining area":
          return sendResponse(res, 400, error.message);
        case "REMAINING_AREA_NOT_FOUND":
          return sendResponse(res, 404, "Remaining area not found");

        case "REMAINING_AREA_ALREADY_PROCESSED":
          return sendResponse(
            res,
            409,
            "This remaining area has already been classified",
          );

        case "PHYSICAL_SHEET_NOT_ALLOCATED":
          return sendResponse(
            res,
            400,
            "A physical sheet must be allocated before creating an offcut",
          );
      }
    }

    console.error("classifyRemainingArea error:", error);
    return sendResponse(res, 500, "Failed to classify remaining area");
  }
};
export const getOptimizationsByOrderId = async (
  req: Request,
  res: Response,
) => {
  try {
    const orderId = req.params.orderId as string;

    if (!orderId) {
      return sendResponse(res, 400, "Order ID is required");
    }

    const page = Math.max(parseInt(req.query.page as string) || 1, 1);

    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );

    const result = await service.getOptimizationsByOrderId(
      orderId,
      page,
      limit,
    );

    return sendResponse(
      res,
      200,
      "Optimizations fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    console.error("getOptimizationsByOrderId error:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};
