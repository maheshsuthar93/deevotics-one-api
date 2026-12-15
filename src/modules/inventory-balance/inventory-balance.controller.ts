import { Request, Response } from "express";
import * as service from "./inventory-balance.service.js";
import { sendResponse } from "../../utils/apiResponse.js";

export const getInventoryAnalytics = async (req: Request, res: Response) => {
  try {
    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const result = await service.getInventoryAnalytics(companyId);

    return sendResponse(
      res,
      200,
      "Inventory analytics fetched successfully",
      result,
    );
  } catch (error) {
    console.error("Error fetching inventory analytics:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getInventoryBalances = async (req: Request, res: Response) => {
  try {
    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const page = Math.max(
      Number.parseInt(req.query.page as string, 10) || 1,
      1,
    );

    const limit = Math.min(
      Math.max(Number.parseInt(req.query.limit as string, 10) || 20, 1),
      100,
    );

    const result = await service.getInventoryBalances(page, limit, companyId);

    return sendResponse(
      res,
      200,
      "Inventory balances fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    console.error("Error fetching inventory balances:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getInventoryBalanceById = async (req: Request, res: Response) => {
  try {
    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const id = req.params.id as string;

    if (!id) {
      return sendResponse(res, 400, "Inventory balance id is required");
    }

    const inventoryBalance = await service.getInventoryBalanceById(id, companyId);

    if (!inventoryBalance) {
      return sendResponse(res, 404, "Inventory balance not found");
    }

    return sendResponse(
      res,
      200,
      "Inventory balance fetched successfully",
      inventoryBalance,
    );
  } catch (error) {
    console.error("Error fetching inventory balance:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};
