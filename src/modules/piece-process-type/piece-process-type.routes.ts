import { NextFunction, Request, Response, Router } from "express";
import { UserRole } from "../../generated/client.js";
import { sendResponse } from "../../utils/apiResponse.js";
import * as controller from "./piece-process-type.controller.js";

const router = Router();

const authorizeProcessTypeManagement = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const role = (res.locals.authUser as { role?: UserRole } | undefined)?.role;
  if (role === UserRole.ADMIN) return next();
  return sendResponse(res, 403, "Only admins can manage process types");
};

router.get("/", controller.getPieceProcessTypes);
router.get("/:id", controller.getPieceProcessTypeById);
router.post("/", authorizeProcessTypeManagement, controller.createPieceProcessType);
router.put("/:id", authorizeProcessTypeManagement, controller.updatePieceProcessType);
router.delete("/:id", authorizeProcessTypeManagement, controller.deletePieceProcessType);

export default router;
