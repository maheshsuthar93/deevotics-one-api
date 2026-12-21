import { Router } from "express";
import { endpoint } from "./quotation.controller.js";
import { authorizeModule } from "../../middleware/authorization.js";
const router = Router();
router.get("/", endpoint("list"));
router.get("/summary", endpoint("summary"));
router.get("/options", endpoint("options"));
router.post("/preview", endpoint("preview"));
router.post("/", endpoint("create"));
router.get("/:id", endpoint("detail"));
router.get("/:id/pdf", endpoint("pdf"));
router.patch("/:id", endpoint("edit"));
router.delete("/:id", endpoint("delete"));
for (const action of ["duplicate", "send", "approve", "reject", "cancel"])
  router.post("/:id/" + action, endpoint(action));
router.post(
  "/:id/convert-to-order",
  authorizeModule("orders"),
  endpoint("convert-to-order"),
);
export default router;
