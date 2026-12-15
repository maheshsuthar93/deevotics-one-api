import { Request, Response } from "express";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import * as service from "./order-item.service.js";
import * as orderService from "../order/order.service.js";

import {
  createOrderItemSchema,
  updateOrderItemSchema,
} from "./order-item.validation.js";

import { sendResponse } from "../../utils/apiResponse.js";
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
export const getOrderItemsByOrderId = async (req: Request, res: Response) => {
  try {
    const orderId = req.query.orderId as string | undefined;

    if (!orderId) {
      return sendResponse(res, 400, "orderId is required");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const orderExists = await orderService.getOrderById(orderId, companyId);

    if (!orderExists) {
      return sendResponse(res, 404, "Order not found");
    }

    const page = Math.max(
      Number.parseInt(req.query.page as string, 10) || 1,
      1,
    );

    const limit = Math.max(
      Number.parseInt(req.query.limit as string, 10) || 10,
      1,
    );

    const result = await service.getOrderItemsByOrderId(
      page,
      limit,
      orderId,
      companyId,
    );

    return sendResponse(
      res,
      200,
      "Order items fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const createOrderItem = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const validatedData = createOrderItemSchema.parse(req.body);
    const newOrderItem = await service.createOrderItem(validatedData);

    return sendResponse(
      res,
      201,
      "Order item created successfully",
      newOrderItem,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const getOrderItemById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Order item id is required");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const orderItem = await service.getOrderItemById(id as string, companyId);

    if (!orderItem) {
      return sendResponse(res, 404, "Order item not found");
    }

    return sendResponse(res, 200, "Order item fetched successfully", orderItem);
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateOrderItem = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Order item id is required");
    }

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const existingOrderItem = await service.getOrderItemById(
      id as string,
      companyId,
    );

    if (!existingOrderItem) {
      return sendResponse(res, 404, "Order item not found");
    }

    const validatedData = updateOrderItemSchema.parse(req.body);

    const updatedOrderItem = await service.updateOrderItem(
      id as string,
      validatedData,
    );

    return sendResponse(
      res,
      200,
      "Order item updated successfully",
      updatedOrderItem,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const deleteOrderItem = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Order item id is required");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const existingOrderItem = await service.getOrderItemById(
      id as string,
      companyId,
    );

    if (!existingOrderItem) {
      return sendResponse(res, 404, "Order item not found");
    }

    await service.deleteOrderItem(id as string);

    return sendResponse(res, 200, "Order item deleted successfully");
  } catch (error) {
    return handleError(res, error);
  }
};

export const importOrderItemsFromExcel = async (req: Request, res: Response) => {
  try {
    const orderId = String(req.body?.orderId ?? "").trim();
    const file = req.file;

    if (!orderId) {
      return sendResponse(res, 400, "orderId is required");
    }

    if (!file) {
      return sendResponse(res, 400, "Excel file is required in the 'file' field");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const orderExists = await orderService.getOrderById(orderId, companyId);
    if (!orderExists) {
      return sendResponse(res, 404, "Order not found");
    }

    const result = await service.importOrderItemsFromExcel(orderId, file.buffer);

    if (!result.imported) {
      return sendResponse(
        res,
        400,
        "Excel validation failed; no order items were imported",
        {
          totalRows: result.totalRows,
          importedCount: 0,
          issues: result.issues,
        },
      );
    }

    return sendResponse(
      res,
      201,
      `${result.importedCount} order items imported successfully`,
      {
        importedCount: result.importedCount,
        data: result.data,
      },
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const downloadItemsTemplate = (_req: Request, res: Response) => {
  return res.download(
    fileURLToPath(
      new URL("../../../templates/order-items-template.xlsx", import.meta.url),
    ),
    "order-items-template.xlsx",
    (error) => {
      if (error && !res.headersSent) {
        return sendResponse(res, 500, "Unable to download the Items template");
      }
    },
  );
};
