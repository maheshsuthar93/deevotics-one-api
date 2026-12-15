import { Request, Response } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/client.js";

import * as service from "./piece-process.service.js";
import * as orderPartPieceService from "../order-part-piece/order-part-piece.service.js";
import * as pieceProcessTypeService from "../piece-process-type/piece-process-type.service.js";

import { sendResponse } from "../../utils/apiResponse.js";
import { createPieceProcessSchema } from "./piece-process.validation.js";

const getActiveCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getPieceProcesses = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const pieceProcesses = await service.getPieceProcesses(companyId);

    return sendResponse(
      res,
      200,
      "Piece processes fetched successfully",
      pieceProcesses,
    );
  } catch (error) {
    console.error("Error fetching piece processes:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const createPieceProcess = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const validatedData = createPieceProcessSchema.parse(req.body);

    const pieceExists = await orderPartPieceService.getPieceById(
      validatedData.pieceId,
      companyId,
    );

    if (!pieceExists) {
      return sendResponse(res, 404, "Piece not found");
    }

    const processTypeExists =
      await pieceProcessTypeService.getPieceProcessTypeById(
        validatedData.processTypeId,
        companyId,
      );

    if (!processTypeExists) {
      return sendResponse(res, 404, "Process type not found");
    }

    const newPieceProcess = await service.createPieceProcess(validatedData);

    return sendResponse(
      res,
      201,
      "Piece process created successfully",
      newPieceProcess,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Validation error",
      );
    }

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return sendResponse(
        res,
        409,
        "This process is already assigned to the piece",
      );
    }

    console.error("Error creating piece process:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getPieceProcessById = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece process id is required");
    }

    const pieceProcess = await service.getPieceProcessById(
      id as string,
      companyId,
    );

    if (!pieceProcess) {
      return sendResponse(res, 404, "Piece process not found");
    }

    return sendResponse(
      res,
      200,
      "Piece process fetched successfully",
      pieceProcess,
    );
  } catch (error) {
    console.error("Error fetching piece process:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const deletePieceProcess = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece process id is required");
    }

    const existingProcess = await service.getPieceProcessById(
      id as string,
      companyId,
    );

    if (!existingProcess) {
      return sendResponse(res, 404, "Piece process not found");
    }

    await service.deletePieceProcess(id as string, companyId);

    return sendResponse(res, 200, "Piece process deleted successfully");
  } catch (error) {
    console.error("Error deleting piece process:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};
