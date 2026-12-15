import { Request, Response } from "express";
import * as service from "./machine.service.js";
import {
  createMachineSchema,
  machineQuerySchema,
  updateMachineSchema,
} from "./machine.validation.js";
import { handleError, sendResponse } from "../../utils/apiResponse.js";

const authenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getMachines = async (req: Request, res: Response) => {
  try {
    const query = machineQuerySchema.parse(req.query);
    const result = await service.getMachines({
      ...query,
      companyId: authenticatedCompanyId(res),
    });
    return sendResponse(
      res,
      200,
      "Machines fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    return handleError(res, error);
  }
};

export const getMachineById = async (req: Request, res: Response) => {
  try {
    const machine = await service.getMachineById(
      req.params.id as string,
      authenticatedCompanyId(res),
    );
    if (!machine) return sendResponse(res, 404, "Machine not found");
    return sendResponse(res, 200, "Machine fetched successfully", machine);
  } catch (error) {
    return handleError(res, error);
  }
};

export const createMachine = async (req: Request, res: Response) => {
  try {
    const data = createMachineSchema.parse(req.body);
    const machine = await service.createMachine(
      authenticatedCompanyId(res),
      data,
    );
    return sendResponse(res, 201, "Machine created successfully", machine);
  } catch (error) {
    return handleError(res, error);
  }
};

export const updateMachine = async (req: Request, res: Response) => {
  try {
    const data = updateMachineSchema.parse(req.body);
    const machine = await service.updateMachine(
      req.params.id as string,
      authenticatedCompanyId(res),
      data,
    );
    if (!machine) return sendResponse(res, 404, "Machine not found");
    return sendResponse(res, 200, "Machine updated successfully", machine);
  } catch (error) {
    return handleError(res, error);
  }
};

export const deactivateMachine = async (req: Request, res: Response) => {
  try {
    const machine = await service.deactivateMachine(
      req.params.id as string,
      authenticatedCompanyId(res),
    );
    if (!machine) return sendResponse(res, 404, "Machine not found");
    return sendResponse(res, 200, "Machine deactivated successfully", machine);
  } catch (error) {
    return handleError(res, error);
  }
};
