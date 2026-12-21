import { Request, Response } from "express";

import * as service from "./project.service.js";

import { sendResponse, handleError } from "../../utils/apiResponse.js";

import { createProjectSchema, updateProjectSchema } from "./project.validation.js";

const getAuthenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getProjectDropdownOptions = async (
  _req: Request,
  res: Response,
) => {
  try {
    const companyId = getAuthenticatedCompanyId(res);
    const result = await service.getProjectDropdownOptions(companyId);

    return sendResponse(res, 200, "Projects fetched successfully", result.data);
  } catch (error) {
    return handleError(res, error, "Failed to fetch projects");
  }
};
export const getProjects = async (req: Request, res: Response) => {
  try {
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);

    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );

    const customerId = req.query.customerId as string | undefined;

    const companyId = getAuthenticatedCompanyId(res);

    const result = await service.getProjects(
      page,
      limit,
      companyId,
      customerId,
      res.locals.companyAccess.features.orders,
    );

    return sendResponse(
      res,
      200,
      "Projects fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error, "Failed to fetch projects");
  }
};

export const getProjectAnalytics = async (req: Request, res: Response) => {
  try {
    const companyId = getAuthenticatedCompanyId(res);

    const result = await service.getProjectAnalytics(companyId);

    return sendResponse(
      res,
      200,
      "Project analytics fetched successfully",
      result,
    );
  } catch (error) {
    return handleError(res, error, "Failed to fetch project analytics");
  }
};

export const createProject = async (req: Request, res: Response) => {
  try {
    const customerId = req.params.customerId as string;

    if (!customerId) {
      throw new Error("Customer ID is required");
    }

    const validatedData = createProjectSchema.parse(req.body);
    const companyId = getAuthenticatedCompanyId(res);

    const project = await service.createProject({
      ...validatedData,
      customerId,
    }, companyId);

    return sendResponse(res, 201, "Project created successfully", project);
  } catch (error) {
    return handleError(res, error, "Failed to create project");
  }
};

export const getProjectById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = getAuthenticatedCompanyId(res);

    const project = await service.getProjectById(id, companyId,res.locals.companyAccess.features.orders);

    if (!project) {
      return sendResponse(res, 404, "Project not found");
    }

    return sendResponse(res, 200, "Project fetched successfully", project);
  } catch (error) {
    return handleError(res, error, "Failed to fetch project");
  }
};

export const updateProject = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    if (!id) {
      throw new Error("Project ID is required");
    }

    const companyId = getAuthenticatedCompanyId(res);

    const validatedData = updateProjectSchema.parse(req.body);

    const project = await service.updateProject(id, companyId, validatedData);

    return sendResponse(res, 200, "Project updated successfully", project);
  } catch (error) {
    return handleError(res, error, "Failed to update project");
  }
};

export const deleteProject = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = getAuthenticatedCompanyId(res);

    await service.deleteProject(id, companyId);

    return sendResponse(res, 200, "Project deleted successfully");
  } catch (error) {
    return handleError(res, error, "Failed to delete project");
  }
};
