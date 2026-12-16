import { Request, Response } from "express";
import { z } from "zod";
import { sendResponse } from "../../utils/apiResponse.js";
import * as service from "./material.service.js";
import {
  createMaterialSchema,
  updateMaterialSchema,
} from "./material.validation.js";

const authenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getMaterialMetadata = (_req: Request, res: Response) =>
  sendResponse(res, 200, "Material options fetched successfully", service.materialMetadata);

const duplicateMaterial = (res: Response) =>
  sendResponse(res, 409, "An equivalent material already exists in this company. Check the Material Master, including inactive materials.");

export const getMaterials = async (req: Request, res: Response) => {
  try {
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);
    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );
    const search = (req.query.search as string | undefined)?.trim();
    const result = await service.getMaterials(
      authenticatedCompanyId(res),
      page,
      limit,
      search || undefined,
    );
    return sendResponse(
      res,
      200,
      "Materials fetched successfully",
      result.data.map(service.materialResponse),
      result.pagination,
    );
  } catch (error) {
    console.error("Error fetching materials:", error);
    return sendResponse(res, 500, "Internal server error");
  }
};

export const getMaterialDropdownOptions = async (
  _req: Request,
  res: Response,
) => {
  try {
    const materials = await service.getMaterialDropdownOptions(
      authenticatedCompanyId(res),
    );
    return sendResponse(res, 200, "Materials fetched successfully", materials.map(service.materialResponse));
  } catch (error) {
    console.error("Error fetching material options:", error);
    return sendResponse(res, 500, "Failed to fetch materials");
  }
};

export const createMaterial = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const validatedData = createMaterialSchema.parse(req.body);
    const companyId = authenticatedCompanyId(res);
    const material = await service.createMaterial(companyId, validatedData);
    return sendResponse(res, 201, "Material created successfully", service.materialResponse(material));
  } catch (error) {
    if (service.isDuplicateMaterial(error)) return duplicateMaterial(res);
    if (error instanceof z.ZodError) {
      return sendResponse(res, 400, error.issues[0]?.message);
    }
    console.error("Error creating material:", error);
    return sendResponse(res, 500, "Internal server error");
  }
};

export const getMaterialById = async (req: Request, res: Response) => {
  try {
    const material = await service.getMaterialById(
      req.params.id as string,
      authenticatedCompanyId(res),
    );
    if (!material) return sendResponse(res, 404, "Material not found");
    return sendResponse(res, 200, "Material fetched successfully", service.materialResponse(material));
  } catch (error) {
    console.error("Error fetching material:", error);
    return sendResponse(res, 500, "Internal server error");
  }
};

export const updateMaterial = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }
    const validatedData = updateMaterialSchema.parse(req.body);
    const material = await service.updateMaterial(
      req.params.id as string,
      authenticatedCompanyId(res),
      validatedData,
    );
    if (!material) return sendResponse(res, 404, "Material not found");
    return sendResponse(res, 200, "Material updated successfully", service.materialResponse(material));
  } catch (error) {
    if (service.isDuplicateMaterial(error)) return duplicateMaterial(res);
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message || "Validation error",
      );
    }
    if (error instanceof Error && error.message.startsWith("Create a separate"))
      return sendResponse(res, 409, error.message);
    console.error("Error updating material:", error);
    return sendResponse(res, 500, "Internal server error");
  }
};

export const deleteMaterial = async (req: Request, res: Response) => {
  try {
    const material = await service.deleteMaterial(
      req.params.id as string,
      authenticatedCompanyId(res),
    );
    if (!material) return sendResponse(res, 404, "Material not found");
    return sendResponse(res, 200, "Material deleted successfully");
  } catch (error) {
    console.error("Error deleting material:", error);
    return sendResponse(res, 500, "Failed to delete material");
  }
};
