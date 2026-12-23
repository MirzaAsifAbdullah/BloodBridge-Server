import { Router } from "express";
import {
  getRequests,
  getRequestById,
  createRequest,
} from "../controllers/request.controller.js";

const router = Router();

router.get("/", getRequests);
router.get("/:id", getRequestById);
// TODO: Add JWT auth + role middleware here later
router.post("/", createRequest);

export default router;
