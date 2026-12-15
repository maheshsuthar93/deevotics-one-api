import { Router } from "express";
import multer from "multer";
import * as controller from "./order-item.controller.js";

const router = Router();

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

router.get("/", controller.getOrderItemsByOrderId);
router.get("/template", controller.downloadItemsTemplate);
router.post("/import", upload.single("file"), controller.importOrderItemsFromExcel);
router.get("/:id", controller.getOrderItemById);
router.post("/", controller.createOrderItem);
router.put("/:id", controller.updateOrderItem);
router.delete("/:id", controller.deleteOrderItem);

export default router;
