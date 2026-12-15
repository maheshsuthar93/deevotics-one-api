import { Request, Response } from "express";

import * as service from "./user.service.js";

import { sendResponse, handleError } from "../../utils/apiResponse.js";

import { createUserSchema, updateUserSchema } from "./user.validation.js";

const userScope = (res: Response) => ({
  companyId: (res.locals.selectedCompanyId ?? res.locals.authUser.companyId) as string,
  platform: Boolean(res.locals.platformUser),
});

export const getUsers = async (req: Request, res: Response) => {
  try {
    const page = Math.max(parseInt(req.query.page as string) || 1, 1);

    const limit = Math.min(
      Math.max(parseInt(req.query.limit as string) || 20, 1),
      100,
    );

    const scope = userScope(res);

    const result = await service.getAllUsers(page, limit, scope);

    return sendResponse(
      res,
      200,
      "Users fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error, "Failed to fetch users");
  }
};

export const createUser = async (req: Request, res: Response) => {
  try {
    const scope = userScope(res);
    const validatedData = createUserSchema.parse(req.body);

    if (!scope.platform && validatedData.role === "ADMIN") {
      return sendResponse(res, 403, "Only platform administrators can assign the admin role");
    }
    const companyId = scope.companyId;
    if (validatedData.companyId && validatedData.companyId !== companyId) {
      return sendResponse(res, 403, "Invalid company");
    }
    const user = await service.createUser({
      ...validatedData,
      companyId,
    });

    return sendResponse(res, 201, "User created successfully", user);
  } catch (error) {
    if (error instanceof service.UserError) return sendResponse(res, error.statusCode, error.message);
    return handleError(res, error, "Failed to create user");
  }
};

export const updateUser = async (req: Request, res: Response) => {
  try {
    const userId = req.params.id as string;
    const scope = userScope(res);

    const validatedData = updateUserSchema.parse(req.body);
    if (!scope.platform && validatedData.role === "ADMIN") {
      return sendResponse(res, 403, "Only platform administrators can assign the admin role");
    }

    const updatedUser = await service.updateUser(
      userId,
      scope,
      validatedData,
    );

    return sendResponse(res, 200, "User updated successfully", updatedUser);
  } catch (error) {
    if (error instanceof service.UserError) return sendResponse(res, error.statusCode, error.message);
    return handleError(res, error, "Failed to update user");
  }
};

export const getUserById = async (req: Request, res: Response) => {
  try {
    const userId = req.params.id as string;

    const scope = userScope(res);
    const user = await service.getUserById(userId, scope);

    if (!user) {
      return sendResponse(res, 404, "User not found");
    }

    return sendResponse(res, 200, "User fetched successfully", user);
  } catch (error) {
    return handleError(res, error, "Failed to fetch user");
  }
};
