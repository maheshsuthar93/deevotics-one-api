import { Request, Response } from "express";
import { z } from "zod";

import * as service from "./order-part-piece.service.js";
import * as orderItemPartService from "../order-item-part/order-item-part.service.js";

import { sendResponse } from "../../utils/apiResponse.js";
import {
  createPieceSchema,
  updatePieceSchema,
} from "./order-part-piece.validation.js";

const getActiveCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getPiecesByPartId = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const partId = req.query.partId as string | undefined;

    if (!partId) {
      return sendResponse(res, 400, "partId is required");
    }

    const partExists = await orderItemPartService.getOrderItemPartById(partId);

    if (!partExists || partExists.isDeleted) {
      return sendResponse(res, 404, "Part not found");
    }

    const page = Math.max(
      Number.parseInt(req.query.page as string, 10) || 1,
      1,
    );

    const limit = Math.max(
      Number.parseInt(req.query.limit as string, 10) || 10,
      1,
    );

    const result = await service.getPiecesByPartId(
      page,
      limit,
      partId,
      companyId,
    );

    return sendResponse(
      res,
      200,
      "Pieces fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    console.error("Error fetching pieces:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const createPiece = async (req: Request, res: Response) => {
  try {
    const partId = req.params.partId;

    if (!partId) {
      return sendResponse(res, 400, "partId is required");
    }

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const partExists = await orderItemPartService.getOrderItemPartById(
      partId as string,
    );

    if (!partExists || partExists.isDeleted) {
      return sendResponse(res, 404, "Part not found");
    }

    const validatedData = createPieceSchema.parse(req.body);

    const newPiece = await service.createPiece(partId as string, validatedData);

    return sendResponse(res, 201, "Piece created successfully", newPiece);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Validation error",
      );
    }

    console.error("Error creating piece:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getPieceById = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece id is required");
    }

    const piece = await service.getPieceById(id as string, companyId);

    if (!piece) {
      return sendResponse(res, 404, "Piece not found");
    }

    return sendResponse(res, 200, "Piece fetched successfully", piece);
  } catch (error) {
    console.error("Error fetching piece:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getPieceByCode = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const rawPieceCode = req.params.pieceCode;
    const pieceCode = Array.isArray(rawPieceCode)
      ? rawPieceCode[0]?.trim()
      : rawPieceCode?.trim();
    if (!pieceCode) return sendResponse(res, 400, "Piece code is required");

    const piece = await service.getPieceByCode(pieceCode, companyId);
    if (!piece) return sendResponse(res, 404, "Piece not found");

    return sendResponse(res, 200, "Piece fetched successfully", piece);
  } catch (error) {
    console.error("Error fetching piece by code:", error);
    return sendResponse(res, 500, "Internal server error");
  }
};

export const updatePiece = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece id is required");
    }

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const existingPiece = await service.getPieceById(id as string, companyId);

    if (!existingPiece) {
      return sendResponse(res, 404, "Piece not found");
    }

    const validatedData = updatePieceSchema.parse(req.body);

    const updatedPiece = await service.updatePiece(id as string, validatedData);

    return sendResponse(res, 200, "Piece updated successfully", updatedPiece);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Validation error",
      );
    }

    console.error("Error updating piece:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const deletePiece = async (req: Request, res: Response) => {
  try {
    const companyId = getActiveCompanyId(res);

    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Piece id is required");
    }

    const existingPiece = await service.getPieceById(id as string, companyId);

    if (!existingPiece) {
      return sendResponse(res, 404, "Piece not found");
    }

    await service.deletePiece(id as string);

    return sendResponse(res, 200, "Piece deleted successfully");
  } catch (error) {
    console.error("Error deleting piece:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const generatePiecesForPart = async (req: Request, res: Response) => {
  try {
    const partId = req.params.partId;
    console.log("Received partId:", partId);
    if (!partId) {
      return sendResponse(res, 400, "partId is required");
    }

    const partExists = await orderItemPartService.getOrderItemPartById(
      partId as string,
    );

    if (!partExists || partExists.isDeleted) {
      return sendResponse(res, 404, "Part not found");
    }

    const generatedPieces = await service.generatePiecesForPart(partExists);

    return sendResponse(
      res,
      201,
      "Pieces generated successfully for the part",
      generatedPieces,
    );
  } catch (error) {
    console.error("Error generating pieces for part:", error);

    if (
      error instanceof Error &&
      error.message === "Pieces have already been generated for this part"
    ) {
      return sendResponse(res, 409, error.message);
    }

    return sendResponse(res, 500, "Internal server error");
  }
};

export const updatePieceProcessStatusById = async (
  req: Request,
  res: Response,
) => {
  try {
    const companyId = getActiveCompanyId(res);

    const pieceId = req.params.pieceId;

    const { status, remarks, machineId, operatorId, processTypeId } = req.body;

    if (!pieceId || !processTypeId) {
      return sendResponse(res, 400, "pieceId and processTypeId are required");
    }

    if (!status) {
      return sendResponse(res, 400, "status is required");
    }

    const process = await service.updatePieceProcessStatus(
      pieceId as string,
      processTypeId,
      companyId,
      status,
      remarks,
      machineId,
      operatorId,
    );

    return sendResponse(
      res,
      200,
      "Piece process status updated successfully",
      process,
    );
  } catch (error) {
    console.error("Error updating piece process status:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getAvailablePiecesForPackaging = async (
  req: Request,
  res: Response,
) => {
  try {
    const { orderId } = req.params;

    if (!orderId) {
      return sendResponse(res, 400, "orderId is required");
    }

    const pieces = await service.getAvailablePiecesForPackaging(
      orderId as string,
    );

    return sendResponse(
      res,
      200,
      "Available pieces fetched successfully",
      pieces,
    );
  } catch (error) {
    console.error("Error fetching available pieces:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};
