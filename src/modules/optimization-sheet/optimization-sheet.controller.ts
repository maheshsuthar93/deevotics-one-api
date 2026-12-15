import { Request, Response } from "express";
import * as service from "./optimization-sheet.service.js";
import { log } from "console";
import { sendResponse } from "../../utils/apiResponse.js";
import { z } from "zod";

export const getOptimizationSheetById = async (req: Request, res: Response) => {
  try {
    const id = req.params.sheetId as string;
    if (!id) {
      return sendResponse(res, 400, "Optimization sheet ID is required");
    }
    const optimizationSheet = await service.getOptimizationSheetById(id);
    if (!optimizationSheet) {
      return sendResponse(res, 404, "Optimization sheet not found");
    }
    sendResponse(
      res,
      200,
      "Optimization sheet fetched successfully",
      optimizationSheet,
    );
  } catch (error) {
    if (error instanceof Error) {
      sendResponse(res, 400, error.message);
    } else {
      sendResponse(res, 500, "Internal server error");
    }
  }
};
