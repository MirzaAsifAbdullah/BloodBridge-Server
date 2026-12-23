import { Router } from "express";
import { getDonors, createDonor } from "../controllers/donor.controller.js";

const router = Router();

router.get("/", getDonors);
router.post("/", createDonor);

export default router;
