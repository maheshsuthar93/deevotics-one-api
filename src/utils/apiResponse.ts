import { Response } from "express";
import z from "zod";

export const sendResponse = (
  res: Response,
  statusCode: number,
  message: string,
  data: any = null,
  pagination: any = null,
) => {
  return res.status(statusCode).json({
    success: statusCode < 400,
    statusCode,
    message,
    data,
    ...(pagination && { pagination }),
  });
};

export const handleError = (
  res: Response,
  error: unknown,
  fallbackMessage = "Internal server error",
) => {
  if (error instanceof z.ZodError) {
    return sendResponse(
      res,
      400,
      error.issues[0]?.message ?? "Validation error",
    );
  }

  // Keep database and implementation details in server logs. Prisma errors can
  // contain generated SQL, filesystem paths, and schema names that should not
  // be returned to API clients.
  console.error("Request failed:", error);

  const prismaCode =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code: unknown }).code)
      : undefined;

  switch (prismaCode) {
    case "P2021":
    case "P2022":
    case "P1000":
    case "P1001":
    case "P1002":
    case "P1008":
    case "P1017":
      return sendResponse(
        res,
        503,
        "The service is temporarily unavailable due to a database issue. Please try again later or contact support.",
      );
    case "P2002":
      return sendResponse(res, 409, "A record with these details already exists.");
    case "P2003":
      return sendResponse(
        res,
        400,
        "This record cannot be changed because it is referenced by other records.",
      );
    case "P2025":
      return sendResponse(res, 404, "The requested record could not be found.");
  }

  return sendResponse(res, 500, fallbackMessage);
};
