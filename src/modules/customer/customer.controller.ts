import { Request, Response } from "express";

import * as service from "./customer.service.js";

import { sendResponse, handleError } from "../../utils/apiResponse.js";

import {
  createCustomerSchema,
  updateCustomerSchema,
} from "./customer.validation.js";

const getAuthenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getCustomerDropdownOptions = async (
  req: Request,
  res: Response,
) => {
  try {
    const companyId = getAuthenticatedCompanyId(res);

    const result = await service.getCustomerDropdownOptions(companyId);

    return sendResponse(res, 200, "Customers fetched successfully", result.data);
  } catch (error) {
    return handleError(res, error, "Failed to fetch customers");
  }
};

export const getCustomers = async (req: Request, res: Response) => {
  try {
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);

    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );

    const authUser = res.locals.authUser as { companyId: string };
    const companyId = authUser.companyId;

    if (!companyId) {
      throw new Error("Company ID is required for the logged-in user");
    }

    const result = await service.getCustomers(page, limit, companyId,res.locals.companyAccess.features.orders);

    return sendResponse(
      res,
      200,
      "Customers fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error, "Failed to fetch customers");
  }
};

export const getCustomerAnalytics = async (req: Request, res: Response) => {
  try {
    const companyId = getAuthenticatedCompanyId(res);
    const result = await service.getCustomerAnalytics(companyId);

    return sendResponse(
      res,
      200,
      "Customer analytics fetched successfully",
      result,
    );
  } catch (error) {
    return handleError(res, error, "Failed to fetch customer analytics");
  }
};

export const createCustomer = async (req: Request, res: Response) => {
  try {
    const validatedData = createCustomerSchema.parse(req.body);

    const companyId = getAuthenticatedCompanyId(res);

    const customer = await service.createCustomer({
      ...validatedData,
      companyId,
    });

    return sendResponse(res, 201, "Customer created successfully", customer);
  } catch (error) {
    return handleError(res, error, "Failed to create customer");
  }
};

export const getCustomerById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = getAuthenticatedCompanyId(res);

    const customer = await service.getCustomerById(id, companyId,res.locals.companyAccess.features.orders);

    if (!customer) {
      return sendResponse(res, 404, "Customer not found");
    }

    return sendResponse(res, 200, "Customer fetched successfully", customer);
  } catch (error) {
    return handleError(res, error, "Failed to fetch customer");
  }
};

export const updateCustomer = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    if (!id) {
      throw new Error("Customer ID is required");
    }

    const companyId = getAuthenticatedCompanyId(res);

    const validatedData = updateCustomerSchema.parse(req.body);

    const customer = await service.updateCustomer(id, companyId, validatedData);

    return sendResponse(res, 200, "Customer updated successfully", customer);
  } catch (error) {
    return handleError(res, error, "Failed to update customer");
  }
};

export const deleteCustomer = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;

    const companyId = getAuthenticatedCompanyId(res);

    await service.deleteCustomer(id, companyId);

    return sendResponse(res, 200, "Customer deleted successfully");
  } catch (error) {
    return handleError(res, error, "Failed to delete customer");
  }
};
