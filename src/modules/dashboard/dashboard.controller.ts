import { Request, Response } from "express";
import * as service from "./dashboard.service.js";
import { sendResponse } from "../../utils/apiResponse.js";

export const getDashboardAnalytics = async (req: Request, res: Response) => {
  const { companyId } = res.locals.authUser as { companyId: string };
  const result = await service.getDashboardAnalytics(companyId);
  sendResponse(res, 200, "Dashboard analytics fetched successfully", result);
};
export const getOrders = async (req: Request, res: Response) => {
  const page = Math.max(parseInt(req.query.page as string) || 1, 1);
  const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 20, 1), 100);
  const { companyId } = res.locals.authUser as { companyId: string };
  const result = await service.getOrders(page, limit, companyId);

  sendResponse(
    res,
    200,
    "Orders fetched successfully",
    result.data,
    result.pagination,
  );
};
