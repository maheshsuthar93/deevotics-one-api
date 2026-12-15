import { NextFunction, Request, Response } from "express";
import * as optimizationLayoutService from "./optimization-layout.service.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { log } from "console";

export const getOptimizationLayoutById = async (
  req: Request,
  res: Response,
) => {
  try {
    const { layoutId } = req.params;

    const layout = await optimizationLayoutService.getOptimizationLayoutById(
      layoutId as string,
    );

    sendResponse(res, 200, "Optimization layout fetched successfully", layout);
  } catch (error) {
    if (error instanceof Error) {
      sendResponse(res, 400, error.message);
    } else {
      sendResponse(res, 500, "Internal server error");
    }
  }
};

export const selectOptimizationLayout = async (req: Request, res: Response) => {
  try {
    const { layoutId } = req.params;

    const layout = await optimizationLayoutService.selectOptimizationLayout(
      layoutId as string,
    );

    sendResponse(res, 200, "Optimization layout selected successfully", layout);
  } catch (error) {
    if (error instanceof Error) {
      sendResponse(res, 400, error.message);
    } else {
      sendResponse(res, 500, "Internal server error");
    }
  }
};
export const cancelOptimizationLayout = async (req: Request, res: Response) => {
  try {
    const { layoutId } = req.params;

    const layout = await optimizationLayoutService.cancelOptimizationLayout(
      layoutId as string,
    );

    sendResponse(
      res,
      200,
      "Optimization layout cancelled successfully",
      layout,
    );
  } catch (error) {
    if (error instanceof Error) {
      sendResponse(res, 400, error.message);
    } else {
      sendResponse(res, 500, "Internal server error");
    }
  }
};
export const startOptimizationProduction = async (
  req: Request,
  res: Response,
) => {
  try {
    const { layoutId } = req.params;

    if (!layoutId) {
      return sendResponse(res, 400, "Optimization layout ID is required");
    }

    const layout = await optimizationLayoutService.startOptimizationProduction(
      layoutId as string,
    );

    sendResponse(
      res,
      200,
      "Optimization production started successfully",
      layout,
    );
  } catch (error) {
    if (error instanceof Error) {
      sendResponse(res, 400, error.message);
    } else {
      sendResponse(res, 500, "Internal server error");
    }
  }
};
export const completeOptimizationProduction = async (
  req: Request,
  res: Response,
) => {
  try {
    const { layoutId } = req.params;

    if (!layoutId) {
      return sendResponse(res, 400, "Optimization layout ID is required");
    }

    const layout =
      await optimizationLayoutService.completeOptimizationProduction(
        layoutId as string,
      );

    sendResponse(
      res,
      200,
      "Optimization production completed successfully",
      layout,
    );
  } catch (error) {
    if (error instanceof Error) {
      sendResponse(res, 400, error.message);
    } else {
      sendResponse(res, 500, "Internal server error");
    }
  }
};
