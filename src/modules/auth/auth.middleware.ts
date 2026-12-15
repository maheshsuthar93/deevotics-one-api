import { NextFunction, Request, Response } from "express";
import { UserStatus } from "../../generated/browser.js";
import { prisma } from "../../config/prisma.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { verifyAccessToken } from "./auth.service.js";

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const authorization = req.headers.authorization;
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice("Bearer ".length).trim()
    : "";
  const claims = token ? verifyAccessToken(token) : null;

  if (!claims) return sendResponse(res, 401, "Authentication required");

  try {
    // Use current database membership and role so revoked or changed accounts
    // cannot keep using stale token claims.
    const user = await prisma.user.findUnique({
      where: { id: claims.id },
      select: {
        id: true,
        role: true,
        companyId: true,
        status: true,
        company: { select: { isActive: true } },
      },
    });
    if (!user || user.status !== UserStatus.ACTIVE) {
      return sendResponse(res, 401, "Authentication required");
    }
    if (!user.company.isActive) return sendResponse(res, 403, "Company is inactive");
    if (claims.companyId !== user.companyId || claims.role !== user.role) {
      return sendResponse(res, 401, "Membership changed");
    }

    res.locals.authUser = {
      id: user.id,
      role: user.role,
      companyId: user.companyId,
    };
    return next();
  } catch {
    return sendResponse(res, 500, "Failed to authenticate request");
  }
}
