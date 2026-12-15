import { Request, Response } from "express";
import * as service from "./optimization-material-group.service.js";
import * as orderService from "../order/order.service.js";
import { log } from "console";
import { sendResponse } from "../../utils/apiResponse.js";
import { createOptimizationSchema } from "./optimization-material-group.validation.js";
import { z } from "zod";

export const getMaterialGroupById = async (req: Request, res: Response) => {
  try {
    const id = req.params.materialGroupId as string;
    log("Fetching material group with ID:", id);
    if (!id) {
      return sendResponse(res, 400, "Material group ID is required");
    }
    const materialGroup = await service.getOptimizationMaterialGroupById(id);
    if (!materialGroup) {
      return sendResponse(res, 404, "Material group not found");
    }
    sendResponse(
      res,
      200,
      "Material group fetched successfully",
      materialGroup,
    );
  } catch (error) {
    log("Error fetching material group:", error);
    if (error instanceof Error) {
      sendResponse(res, 400, error.message);
    } else {
      sendResponse(res, 500, "Internal server error");
    }
  }
};
export const runOptimizationMaterialGroup = async (
  req: Request,
  res: Response,
) => {
  try {
    log("runOptimizationMaterialGroup called with params:", req.params);
    const materialGroupId = req.params.materialGroupId as string;

    if (!materialGroupId) {
      return sendResponse(res, 400, "Material group ID is required");
    }

    const optimizationMaterialGroup =
      await service.runOptimizationMaterialGroup(materialGroupId);

    sendResponse(
      res,
      200,
      "Optimization material group processed successfully",
      optimizationMaterialGroup,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      sendResponse(res, 400, error.issues[0]?.message);
    } else {
      log("Error creating optimization:", error);

      if (error instanceof Error) {
        sendResponse(res, 400, error.message);
      } else {
        sendResponse(res, 500, "Internal server error");
      }
    }
  }
};
export const updateOptimizationMaterialGroupStatus = async (
  req: Request,
  res: Response,
) => {
  try {
    log(
      "updateOptimizationMaterialGroupStatus called with params:",
      req.params,
      "and body:",
      req.body,
    );
    const materialGroupId = req.params.materialGroupId as string;
    const { status } = req.body;

    if (!materialGroupId) {
      return sendResponse(res, 400, "Material group ID is required");
    }

    if (!status) {
      return sendResponse(res, 400, "Status is required");
    }

    const updatedMaterialGroup =
      await service.updateOptimizationMaterialGroupStatus(
        materialGroupId,
        status,
      );

    sendResponse(
      res,
      200,
      "Optimization material group status updated successfully",
      updatedMaterialGroup,
    );
  } catch (error) {
    log("Error updating optimization material group status:", error);
    if (error instanceof z.ZodError) {
      sendResponse(res, 400, error.issues[0]?.message);
    } else {
      log("Error updating optimization material group status:", error);

      if (error instanceof Error) {
        sendResponse(res, 400, error.message);
      } else {
        sendResponse(res, 500, "Internal server error");
      }
    }
  }
};
