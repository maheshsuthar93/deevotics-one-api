import { Router } from "express";
import * as controller from "./project.controller.js";

const router = Router();

router.get("/", controller.getProjects);
router.get("/dropdown/:companyId", controller.getProjectDropdownOptions);

router.get("/analytics", controller.getProjectAnalytics);

router.post("/:customerId", controller.createProject);

router.get("/:id", controller.getProjectById);

router.put("/:id", controller.updateProject);

router.delete("/:id", controller.deleteProject);

export default router;
