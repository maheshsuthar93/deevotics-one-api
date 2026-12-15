import { Request, Response } from "express";
import * as service from "./company.service.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { createCompanySchema, updateCompanySchema } from "./company.validation.js";
import { z } from "zod";

export const getCompanies = async (req: Request, res: Response) => {
  try {
    const authUser = res.locals.authUser as { id: string; role: string; companyId: string };
    const companies = res.locals.platformUser
      ? await service.getCompanies()
      : [await service.getCompanyById(authUser.companyId)].filter(Boolean);

    return sendResponse(res, 200, "Companies fetched successfully", companies);
  } catch (error) {
    console.error("Error fetching companies:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const createCompany = async (req: Request, res: Response) => {
  try {
    if (!res.locals.platformUser) return sendResponse(res, 403, "Only super admins can create companies");
    const validatedData = createCompanySchema.parse(req.body);

    const company = await service.createCompany(validatedData);

    return sendResponse(res, 201, "Company created successfully", company);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Invalid request data",
      );
    }

    console.error("Error creating company:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getCompanyById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendResponse(res, 400, "ID is required");
    }

    const authUser = res.locals.authUser as { role: string; companyId: string };
    if (!res.locals.platformUser && authUser.companyId !== id) {
      return sendResponse(res, 404, "Company not found");
    }
    const company = await service.getCompanyById(id as string);

    if (!company) {
      return sendResponse(res, 404, "Company not found");
    }

    return sendResponse(res, 200, "Company fetched successfully", company);
  } catch (error) {
    console.error("Error fetching company:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const updateCompany = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendResponse(res, 400, "ID is required");
    }

    const authUser = res.locals.authUser as { role: string; companyId: string };
    if (!res.locals.platformUser && authUser.companyId !== id) {
      return sendResponse(res, 404, "Company not found");
    }
    const existingCompany = await service.getCompanyById(id as string);

    if (!existingCompany) {
      return sendResponse(res, 404, "Company not found");
    }

    const validatedData = updateCompanySchema.parse(req.body);

    if (!res.locals.platformUser && validatedData.isActive !== undefined) return sendResponse(res, 403, "Platform access required");
    const updatedCompany = await service.updateCompany(
      id as string,
      validatedData,
    );

    return sendResponse(
      res,
      200,
      "Company updated successfully",
      updatedCompany,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Invalid request data",
      );
    }

    console.error("Error updating company:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};
