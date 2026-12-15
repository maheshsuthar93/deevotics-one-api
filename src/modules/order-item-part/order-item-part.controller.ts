import { Request, Response } from "express";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import * as service from "./order-item-part.service.js";
import * as orderItemService from "../order-item/order-item.service.js";
import * as materialService from "../material/material.service.js";

import {
  createOrderItemPartSchema,
  updateOrderItemPartSchema,
} from "./order-item-part.validation.js";

import { generatePartNumber } from "../../utils/appUtil.js";
import { sendResponse } from "../../utils/apiResponse.js";

export const downloadPartsTemplate = (_req: Request, res: Response) => {
  return res.download(
    fileURLToPath(
      new URL(
        "../../../templates/order-item-parts-template.xlsx",
        import.meta.url,
      ),
    ),
    "order-item-parts-template.xlsx",
    (error) => {
      if (error && !res.headersSent) {
        return sendResponse(res, 500, "Unable to download the Parts template");
      }
    },
  );
};

export const getOrderItemPartsByItemId = async (
  req: Request,
  res: Response,
) => {
  try {
    const itemId = req.query.itemId as string | undefined;

    if (!itemId) {
      return sendResponse(res, 400, "itemId is required");
    }

    const companyId = (res.locals.authUser as { companyId: string }).companyId;
    const orderItemExists = await orderItemService.getOrderItemById(
      itemId,
      companyId,
    );

    if (!orderItemExists) {
      return sendResponse(res, 404, "Order item not found");
    }

    const page = Math.max(
      Number.parseInt(req.query.page as string, 10) || 1,
      1,
    );

    const limit = Math.max(
      Number.parseInt(req.query.limit as string, 10) || 10,
      1,
    );

    const result = await service.getOrderItemPartsByItemId(page, limit, itemId);

    return sendResponse(
      res,
      200,
      "Order item parts fetched successfully",
      result.data,
      result.pagination,
    );
  } catch (error) {
    console.error("Error fetching order item parts:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const createOrderItemPart = async (req: Request, res: Response) => {
  try {
    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const validatedData = createOrderItemPartSchema.parse(req.body);

    const orderItemExists = await orderItemService.getOrderItemById(
      validatedData.orderItemId,
      (res.locals.authUser as { companyId: string }).companyId,
    );

    if (!orderItemExists) {
      return sendResponse(res, 404, "Order item not found");
    }

    const materialExists = await materialService.getMaterialById(
      validatedData.materialId,
      (res.locals.authUser as { companyId: string }).companyId,
    );

    if (!materialExists) {
      return sendResponse(res, 404, "Material not found");
    }

    if (
      !materialExists.thickness ||
      materialExists.thickness !== validatedData.thickness
    )
      return sendResponse(
        res,
        400,
        "Thickness must match material thickness in mm",
      );
    const partNumber = await generatePartNumber(validatedData.orderItemId);

    const newOrderItemPart = await service.createOrderItemPart({
      ...validatedData,
      grain: validatedData.grain ?? false,
      grainDirection: validatedData.grain
        ? (validatedData.grainDirection ?? "NONE")
        : "NONE",
      partNumber,
    });

    return sendResponse(
      res,
      201,
      "Order item part created successfully",
      newOrderItemPart,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message ?? "Validation error",
      );
    }

    console.error("Error creating order item part:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const getOrderItemPartById = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Order item part id is required");
    }

    const orderItemPart = await service.getOrderItemPartById(id as string);

    if (!orderItemPart || orderItemPart.isDeleted) {
      return sendResponse(res, 404, "Order item part not found");
    }

    return sendResponse(
      res,
      200,
      "Order item part fetched successfully",
      orderItemPart,
    );
  } catch (error) {
    console.error("Error fetching order item part:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const updateOrderItemPart = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Order item part id is required");
    }

    if (!req.body || Object.keys(req.body).length === 0) {
      return sendResponse(res, 400, "Request body cannot be empty");
    }

    const existingPart = await service.getOrderItemPartById(id as string);

    if (!existingPart || existingPart.isDeleted) {
      return sendResponse(res, 404, "Order item part not found");
    }

    const validatedData = updateOrderItemPartSchema.parse(req.body);
    const grain = validatedData.grain ?? existingPart.grain;
    const hasDirectionField = Object.prototype.hasOwnProperty.call(
      validatedData,
      "grainDirection",
    );
    const grainDirection =
      validatedData.grain === false
        ? "NONE"
        : hasDirectionField
          ? validatedData.grainDirection
          : existingPart.grainDirection;
    const hasDirectionalGrain =
      grainDirection === "LENGTH" || grainDirection === "WIDTH";

    if (grain && !hasDirectionalGrain) {
      return sendResponse(
        res,
        400,
        "Select Length or Width when grain is enabled.",
      );
    }
    if (!grain && hasDirectionalGrain) {
      return sendResponse(
        res,
        400,
        "Grain direction can only be set when grain is enabled.",
      );
    }

    if (validatedData.materialId) {
      const materialExists = await materialService.getMaterialById(
        validatedData.materialId,
        (res.locals.authUser as { companyId: string }).companyId,
      );

      if (!materialExists) {
        return sendResponse(res, 404, "Material not found");
      }
    }

    const selected = await materialService.getMaterialById(
      validatedData.materialId ?? existingPart.materialId,
      res.locals.authUser.companyId,
    );
    if (
      !selected?.thickness ||
      selected.thickness !== (validatedData.thickness ?? existingPart.thickness)
    )
      return sendResponse(
        res,
        400,
        "Thickness must match material thickness in mm",
      );
    const updatedOrderItemPart = await service.updateOrderItemPart(
      id as string,
      {
        ...validatedData,
        grain,
        grainDirection: grain ? (grainDirection ?? "NONE") : "NONE",
      },
    );

    return sendResponse(
      res,
      200,
      "Order item part updated successfully",
      updatedOrderItemPart,
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return sendResponse(
        res,
        400,
        error.issues[0]?.message || "Validation error",
      );
    }

    console.error("Error updating order item part:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

export const deleteOrderItemPart = async (req: Request, res: Response) => {
  try {
    const id = req.params.id;

    if (!id) {
      return sendResponse(res, 400, "Order item part id is required");
    }

    const part = await service.getOrderItemPartById(id as string);

    if (!part || part.isDeleted) {
      return sendResponse(res, 404, "Order item part not found");
    }

    await service.deleteOrderItemPart(id as string);

    return sendResponse(res, 200, "Order item part deleted successfully");
  } catch (error) {
    console.error("Error deleting order item part:", error);

    return sendResponse(res, 500, "Internal server error");
  }
};

const getUploadInput = (req: Request) => {
  const orderItemId = String(req.body?.orderItemId ?? "").trim();
  const file = (req as Request & { file?: Express.Multer.File }).file;
  return { orderItemId, file };
};

/** Single API: validate the entire workbook, then save all parts atomically. */
export const importOrderItemParts = async (req: Request, res: Response) => {
  const { orderItemId, file } = getUploadInput(req);

  if (!orderItemId) {
    return sendResponse(res, 400, "orderItemId is required");
  }
  if (!file) {
    return sendResponse(res, 400, "Excel file is required in the 'file' field");
  }

  try {
    const orderItem = await orderItemService.getOrderItemById(
      orderItemId,
      (res.locals.authUser as { companyId: string }).companyId,
    );
    if (!orderItem) {
      return sendResponse(res, 404, "Order item not found");
    }

    const result = await service.importOrderItemParts(
      orderItemId,
      file.buffer,
      (res.locals.authUser as { companyId: string }).companyId,
    );

    if (!result.imported) {
      return sendResponse(
        res,
        400,
        "Excel validation failed; no parts were imported",
        {
          totalRows: result.totalRows,
          validCount: result.validCount,
          errorCount: result.errorCount,
          issues: result.issues,
        },
      );
    }

    return sendResponse(
      res,
      201,
      `${result.importedCount} parts imported successfully`,
      { importedCount: result.importedCount },
    );
  } catch (error) {
    console.error("Error importing order item parts:", error);
    return sendResponse(
      res,
      500,
      "Unable to import parts due to a server error",
    );
  }
};
