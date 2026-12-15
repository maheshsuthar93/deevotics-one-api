import { Router } from "express";
import * as controller from "./customer.controller.js";

const router = Router();

router.get("/", controller.getCustomers);
router.get("/dropdown", controller.getCustomerDropdownOptions);
router.get("/dropdown/:companyId", controller.getCustomerDropdownOptions);

router.get("/analytics", controller.getCustomerAnalytics);

router.post("/", controller.createCustomer);

router.get("/:id", controller.getCustomerById);

router.put("/:id", controller.updateCustomer);

router.delete("/:id", controller.deleteCustomer);

export default router;
