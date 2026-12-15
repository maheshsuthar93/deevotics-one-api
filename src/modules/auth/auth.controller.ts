import { Request, Response } from "express";
import { handleError, sendResponse } from "../../utils/apiResponse.js";
import * as service from "./auth.service.js";
import { loginSchema } from "./auth.validation.js";

export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const result = await service.login(email, password);
    return sendResponse(res, 200, "Login successful", result);
  } catch (error) {
    if (error instanceof service.AuthError) {
      return sendResponse(res, error.statusCode, error.message);
    }
    return handleError(res, error, "Login failed");
  }
};
