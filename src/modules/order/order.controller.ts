import { Request, Response } from "express";
import { z } from "zod";

import * as service from "./order.service.js";
import { createOrderSchema, updateOrderSchema } from "./order.validation.js";
import { sendResponse } from "../../utils/apiResponse.js";

const getPaginationParams = (req: Request) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);

  return { page, limit };
};

const getAuthenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

const handleError = (
  res: Response,
  error: unknown,
  fallbackMessage = "Internal server error",
) => {
  if (error instanceof z.ZodError) {
    return sendResponse(
      res,
      400,
      error.issues[0]?.message ?? "Validation error",
    );
  }

  if (error instanceof Error) {
    return sendResponse(res, 400, error.message);
  }

  return sendResponse(res, 500, fallbackMessage);
};

export const getOrders = async (req: Request, res: Response) => {
  try {
    const { page, limit } = getPaginationParams(req);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const result = await service.getOrders(
      page,
      limit,
      getAuthenticatedCompanyId(res),
      search,
    );

    return sendResponse(
      res,
      200,
      "Orders fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const getOrderAnalytics = async (_req: Request, res: Response) => {
  try {
    const result = await service.getOrderAnalytics(getAuthenticatedCompanyId(res));

    return sendResponse(
      res,
      200,
      "Order analytics fetched successfully",
      result,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const createOrder = async (req: Request, res: Response) => {
  try {
    const data = createOrderSchema.parse(req.body);
    const order = await service.createOrder(data, getAuthenticatedCompanyId(res));

    return sendResponse(res, 201, "Order created successfully", order);
  } catch (error) {
    return handleError(res, error);
  }
};

export const getOrderById = async (req: Request, res: Response) => {
  try {
    const order = await service.getOrderById(req.params.id as string, getAuthenticatedCompanyId(res));

    if (!order) {
      return sendResponse(res, 404, "Order not found");
    }

    return sendResponse(res, 200, "Order fetched successfully", order);
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateOrder = async (req: Request, res: Response) => {
  try {
    const data = updateOrderSchema.parse(req.body);

    const order = await service.updateOrder(req.params.id as string, getAuthenticatedCompanyId(res), data);

    if (!order) {
      return sendResponse(res, 404, "Order not found");
    }

    return sendResponse(res, 200, "Order updated successfully", order);
  } catch (error) {
    return handleError(res, error);
  }
};

export const deleteOrder = async (req: Request, res: Response) => {
  try {
    const deleted = await service.deleteOrder(req.params.id as string, getAuthenticatedCompanyId(res));

    if (!deleted) {
      return sendResponse(res, 404, "Order not found");
    }

    return sendResponse(res, 200, "Order deleted successfully");
  } catch (error) {
    return handleError(res, error);
  }
};

export const getOptimizationsByOrderId = async (
  req: Request,
  res: Response,
) => {
  try {
    const companyId = getAuthenticatedCompanyId(res);
    const order = await service.getOrderById(req.params.orderId as string, companyId);

    if (!order) {
      return sendResponse(res, 404, "Order not found");
    }

    const optimizations = await service.getOptimizationsByOrderId(
      req.params.orderId as string,
    );

    return sendResponse(
      res,
      200,
      "Optimizations fetched successfully",
      optimizations,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const generatePiecesForOrder = async (req: Request, res: Response) => {
  try {
    const companyId = getAuthenticatedCompanyId(res);
    const order = await service.getOrderById(req.params.orderId as string, companyId);
    if (!order) return sendResponse(res, 404, "Order not found");
    const result = await service.generatePiecesForOrder(req.params.orderId as string);
    const message = result.generatedPieces === 0
      ? "All pieces are already generated for this order"
      : `Generated ${result.generatedPieces} pieces across ${result.partsProcessed} parts`;

    return sendResponse(res, 201, message, result);
  } catch (error) {
    return handleError(res, error);
  }
};

// Add to your existing order controller.
export const getOrderDropdownOptions = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;

    if (!projectId) {
      return sendResponse(res, 400, "Project ID is required");
    }

    const orders = await service.getOrderDropdownOptions(projectId as string, getAuthenticatedCompanyId(res));

    return sendResponse(
      res,
      200,
      "Project orders fetched successfully",
      orders,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "Project not found") {
      return sendResponse(res, 404, error.message);
    }

    return sendResponse(res, 500, "Internal server error");
  }
};
