import { prisma } from "../../config/prisma.js";
import { sendResponse } from "../../utils/apiResponse.js";
import { Router } from "express";
import multer from "multer";
import * as controller from "./order-item-part.controller.js";

const router = Router();
router.param("id", async (_req, res, next, id) => {
  const owned = await prisma.orderPart.findFirst({
    where: {
      id,
      orderItem: { order: { companyId: res.locals.authUser.companyId } },
    },
    select: { id: true },
  });
  if (!owned) return sendResponse(res, 404, "Record not found");
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (!/\.(xlsx|xls)$/i.test(file.originalname)) {
      callback(new multer.MulterError("LIMIT_UNEXPECTED_FILE", file.fieldname));
      return;
    }
    callback(null, true);
  },
});

router.get("/", controller.getOrderItemPartsByItemId);
router.get("/template", controller.downloadPartsTemplate);
router.post("/import", upload.single("file"), controller.importOrderItemParts);
router.get("/:id", controller.getOrderItemPartById);
router.post("/", controller.createOrderItemPart);
router.put("/:id", controller.updateOrderItemPart);
router.delete("/:id", controller.deleteOrderItemPart);

export default router;
