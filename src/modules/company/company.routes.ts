import { Router } from "express";
import * as controller from "./company.controller.js";

const router = Router();

router.get("/", controller.getCompanies);

router.get("/:id", controller.getCompanyById);
router.put("/:id", controller.updateCompany);

export default router;
