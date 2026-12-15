import { Request, Response } from "express";
import * as service from "./shipment.service.js";
import { handleError, sendResponse } from "../../utils/apiResponse.js";
import {
  createShipmentSchema,
  updateShipmentSchema,
} from "./shipment.validation.js";
import { z } from "zod";

const getAuthenticatedCompanyId = (res: Response) =>
  (res.locals.authUser as { companyId: string }).companyId;

export const getShipments = async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;

    const result = await service.getShipments(
      page,
      limit,
      getAuthenticatedCompanyId(res),
    );

    return sendResponse(
      res,
      200,
      "Shipments fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    console.error("Error fetching shipments:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const createShipment = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const validatedData = createShipmentSchema.parse(req.body);

    const newShipment = await service.createShipment(
      validatedData,
      getAuthenticatedCompanyId(res),
    );

    return sendResponse(res, 201, "Shipment created successfully", newShipment);
  } catch (error) {
    return handleError(res, error);
  }
};

export const getShipmentById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const shipment = await service.getShipmentById(
      id as string,
      getAuthenticatedCompanyId(res),
    );

    if (!shipment) {
      return sendResponse(res, 404, "Shipment not found");
    }

    return sendResponse(res, 200, "Shipment fetched successfully", shipment);
  } catch (error) {
    console.error("Error fetching shipment:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const updateShipment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const validatedData = updateShipmentSchema.parse(req.body);

    const companyId = getAuthenticatedCompanyId(res);
    const isShipmentExist = await service.getShipmentById(id as string, companyId);

    if (!isShipmentExist) {
      return sendResponse(res, 404, "Shipment not found");
    }

    const updatedShipment = await service.updateShipment(
      id as string,
      validatedData,
      companyId,
    );

    return sendResponse(
      res,
      200,
      "Shipment updated successfully",
      updatedShipment,
    );
  } catch (error) {
    console.error("Error updating shipment:", error);

    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message || "Validation error",
      );
    }

    return sendResponse(res, 500, "Internal server error");
  }
};

export const deleteShipment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const companyId = getAuthenticatedCompanyId(res);
    const shipment = await service.getShipmentById(id as string, companyId);

    if (!shipment) {
      return sendResponse(res, 404, "Shipment not found");
    }

    await service.deleteShipment(id as string, companyId);

    return sendResponse(res, 200, "Shipment deleted successfully");
  } catch (error) {
    console.error("Error deleting shipment:", error);

    if (error instanceof service.ShipmentHasPackagesError) {
      return sendResponse(
        res,
        400,
        "Shipment cannot be deleted because it has packages",
      );
    }

    return sendResponse(res, 500, "Internal server error");
  }
};
export const assignPackageToShipment = async (req: Request, res: Response) => {
  try {
    const { id: shipmentId, packageId } = req.params;

    const packageData = await service.assignPackageToShipment(
      shipmentId as string,
      packageId as string,
      getAuthenticatedCompanyId(res),
    );

    return sendResponse(
      res,
      200,
      "Package assigned to shipment successfully",
      packageData,
    );
  } catch (error) {
    console.error("Error assigning package to shipment:", error);

    return sendResponse(
      res,
      400,
      error instanceof Error ? error.message : "Unable to assign package",
    );
  }
};

export const removePackageFromShipment = async (
  req: Request,
  res: Response,
) => {
  try {
    const { id: shipmentId, packageId } = req.params;

    const packageData = await service.removePackageFromShipment(
      shipmentId as string,
      packageId as string,
      getAuthenticatedCompanyId(res),
    );

    return sendResponse(
      res,
      200,
      "Package removed from shipment successfully",
      packageData,
    );
  } catch (error) {
    console.error("Error removing package from shipment:", error);

    return sendResponse(
      res,
      400,
      error instanceof Error ? error.message : "Unable to remove package",
    );
  }
};

export const dispatchShipment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const shipment = await service.dispatchShipment(
      id as string,
      getAuthenticatedCompanyId(res),
    );

    return sendResponse(res, 200, "Shipment dispatched successfully", shipment);
  } catch (error) {
    console.error("Error dispatching shipment:", error);

    return sendResponse(
      res,
      400,
      error instanceof Error ? error.message : "Unable to dispatch shipment",
    );
  }
};

export const markShipmentInTransit = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const shipment = await service.markShipmentInTransit(
      id as string,
      getAuthenticatedCompanyId(res),
    );

    return sendResponse(res, 200, "Shipment marked as in transit", shipment);
  } catch (error) {
    console.error("Error marking shipment in transit:", error);

    return sendResponse(
      res,
      400,
      error instanceof Error ? error.message : "Unable to update shipment",
    );
  }
};

export const deliverShipment = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const shipment = await service.deliverShipment(
      id as string,
      getAuthenticatedCompanyId(res),
    );

    return sendResponse(res, 200, "Shipment delivered successfully", shipment);
  } catch (error) {
    console.error("Error delivering shipment:", error);

    return sendResponse(
      res,
      400,
      error instanceof Error ? error.message : "Unable to deliver shipment",
    );
  }
};
