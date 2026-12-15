import { Router } from "express";
import * as controller from "./user.controller.js";

const router = Router();

router.get("/", controller.getUsers);

router.post("/", controller.createUser);

router.put("/:id", controller.updateUser);

router.get("/:id", controller.getUserById);

export default router;
