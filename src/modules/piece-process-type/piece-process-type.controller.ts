import { Request, Response } from "express";
import { z } from "zod";
import { Prisma } from "../../generated/client.js";

import * as service from "./piece-process-type.service.js";

import { sendResponse } from "../../utils/apiResponse.js";
import {
  createPieceProcessTypeSchema,
  updatePieceProcessTypeSchema,
} from "./piece-process-type.validation.js";

const getActiveCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getPieceProcessTypes = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const pieceProcessTypes = await service.getPieceProcessTypes(companyId);

    return sendResponse(
      res,
      200,
      "Piece process types fetched successfully",
      pieceProcessTypes,
    );
  } catch (error) {
    console.error("Error fetching piece process types:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const createPieceProcessType = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const validatedData = createPieceProcessTypeSchema.parse(req.body);

    const newPieceProcessType = await service.createPieceProcessType(
      companyId,
      validatedData,
    );

    return sendResponse(
      res,
      201,
      "Piece process type created successfully",
      newPieceProcessType,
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
        "A process type with this name already exists",
      );
    }

    console.error("Error creating piece process type:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getPieceProcessTypeById = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece process type id is required");
    }

    const pieceProcessType = await service.getPieceProcessTypeById(
      id as string,
      companyId,
    );

    if (!pieceProcessType) {
      return sendResponse(res, 404, "Piece process type not found");
    }

    return sendResponse(
      res,
      200,
      "Piece process type fetched successfully",
      pieceProcessType,
    );
  } catch (error) {
    console.error("Error fetching piece process type:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const updatePieceProcessType = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece process type id is required");
    }

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const existingPieceProcessType = await service.getPieceProcessTypeById(
      id as string,
      companyId,
    );

    if (!existingPieceProcessType) {
      return sendResponse(res, 404, "Piece process type not found");
    }

    const validatedData = updatePieceProcessTypeSchema.parse(req.body);

    const updatedPieceProcessType = await service.updatePieceProcessType(
      id as string,
      companyId,
      validatedData,
    );

    return sendResponse(
      res,
      200,
      "Piece process type updated successfully",
      updatedPieceProcessType,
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
        "A process type with this name already exists",
      );
    }

    console.error("Error updating piece process type:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const deletePieceProcessType = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece process type id is required");
    }

    const existingPieceProcessType = await service.getPieceProcessTypeById(
      id as string,
      companyId,
    );

    if (!existingPieceProcessType) {
      return sendResponse(res, 404, "Piece process type not found");
    }

    await service.deletePieceProcessType(id as string, companyId);

    return sendResponse(res, 200, "Piece process type deleted successfully");
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2003"
    ) {
      return sendResponse(
        res,
        409,
        "Process type cannot be deleted because it is assigned to one or more pieces",
      );
    }

    console.error("Error deleting piece process type:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};
