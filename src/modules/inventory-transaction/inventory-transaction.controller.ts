import { StockError } from "./inventory-transaction.service.js";
import { Request, Response } from "express";
import * as service from "./inventory-transaction.service.js";

import { sendResponse } from "../../utils/apiResponse.js";
import { z } from "zod";
import { createInventoryTransactionSchema } from "./inventory-transaction.validation.js";

/**
 * GET /inventory-transactions
 */
export const getInventoryTransactions = async (req: Request, res: Response) => {
  try {
    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );
    const search = (req.query.search as string | undefined)?.trim();
    const result = await service.getInventoryTransactions(
      companyId,
      page,
      limit,
      search || undefined,
    );

    return sendResponse(
      res,
      200,
      "Inventory transactions fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    console.error("Error fetching inventory transactions:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

/**
 * GET /inventory-transactions/:id
 */
export const getInventoryTransactionById = async (
  req: Request,
  res: Response,
) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendResponse(res, 400, "Inventory transaction id is required");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const transaction = await service.getInventoryTransactionById(
      id as string,
      companyId,
    );

    if (!transaction) {
      return sendResponse(res, 404, "Inventory transaction not found");
    }

    return sendResponse(
      res,
      200,
      "Inventory transaction fetched successfully",
      transaction,
    );
  } catch (error) {
    console.error("Error fetching inventory transaction:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

/**
 * POST /inventory-transactions
 */
export const createInventoryTransaction = async (
  req: Request,
  res: Response,
) => {
  try {
    /**
     * Request body validation.
     */
    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    /**
     * Parse material/hardware IDs.
     */
    const validatedData = createInventoryTransactionSchema.parse(req.body);

    const result = await service.createInventoryTransaction(
      validatedData,
      (res.locals.authUser as { companyId: string }).companyId,
    );

    return sendResponse(
      res,
      201,
      "Inventory transaction created successfully",
      result,
    );
  } catch (error) {
    /**
     * Zod validation error.
     */
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Validation error",
      );
    }

    /**
     * Business errors.
     */
    if (error instanceof Error) {
      const clientErrors = [
        "Warehouse not found",
        "Material not found",
        "Hardware not found",
        "Insufficient inventory",
        "Insufficient reserved inventory",
        "Inventory balance not found",
        "Either materialId or hardwareId must be provided",
        "Only one of materialId or hardwareId can be provided",
        "Quantity change must be greater than 0",
        "Reserved inventory cannot exceed on-hand inventory",
        "Unsupported inventory transaction type",
      ];

      if (error instanceof StockError || clientErrors.includes(error.message)) {
        return sendResponse(res, 400, error.message);
      }
    }

    console.error("Error creating inventory transaction:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};
