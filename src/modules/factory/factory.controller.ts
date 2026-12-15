import { Request, Response } from "express";
import { z } from "zod";

import * as service from "./factory.service.js";
import { createFactorySchema, updateFactorySchema } from "./factory.validation.js";

import { handleError, sendResponse } from "../../utils/apiResponse.js";

const authenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getFactories = async (req: Request, res: Response) => {
  try {
    const companyId = res.locals.selectedCompanyId ?? authenticatedCompanyId(res);

    const factories = await service.getFactories(companyId);

    return sendResponse(res, 200, "Factories fetched successfully", factories);
  } catch (error) {
    return handleError(res, error);
  }
};

export const createFactory = async (req: Request, res: Response) => {
  try {
    const validatedData = createFactorySchema.parse(req.body);

    const factory = await service.createFactory(authenticatedCompanyId(res), {
      name: validatedData.name,
      address: validatedData.address,
      city: validatedData.city,
      state: validatedData.state,
      phone: validatedData.phone,
      email: validatedData.email,
      isActive: validatedData.isActive,
      kerf: validatedData.kerf,
    });

    return sendResponse(res, 201, "Factory created successfully", factory);
  } catch (error) {
    return handleError(res, error);
  }
};

export const getFactoryById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendResponse(res, 400, "Factory ID is required");
    }

    const companyId = authenticatedCompanyId(res);

    const factory = await service.getFactoryById(id as string, companyId);

    if (!factory) {
      return sendResponse(res, 404, "Factory not found");
    }

    return sendResponse(res, 200, "Factory fetched successfully", factory);
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateFactory = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendResponse(res, 400, "Factory ID is required");
    }

    const companyId = authenticatedCompanyId(res);

    const existingFactory = await service.getFactoryById(
      id as string,
      companyId,
    );

    if (!existingFactory) {
      return sendResponse(res, 404, "Factory not found");
    }

    const validatedData = updateFactorySchema.parse(req.body);

    const updatedFactory = await service.updateFactory(
      id as string,
      companyId,
      validatedData,
    );

    return sendResponse(
      res,
      200,
      "Factory updated successfully",
      updatedFactory,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const deleteFactory = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return sendResponse(res, 400, "Factory ID is required");
    }

    const companyId = authenticatedCompanyId(res);

    const existingFactory = await service.getFactoryById(
      id as string,
      companyId,
    );

    if (!existingFactory) {
      return sendResponse(res, 404, "Factory not found");
    }

    const deletedFactory = await service.deleteFactory(id as string, companyId);

    return sendResponse(
      res,
      200,
      "Factory deleted successfully",
      deletedFactory,
    );
  } catch (error) {
    return handleError(res, error);
  }
};
