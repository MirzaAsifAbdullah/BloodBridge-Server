import { Router } from "express";
import {
  getRequests,
  getMyRequests,
  getAllRequests,
  manageRequestStatus,
  updateRequestStatus,
  updateRequest,
  deleteRequest,
  getRequestById,
  createRequest,
} from "../controllers/request.controller.js";
import { getDonors, createDonor } from "../controllers/donor.controller.js";
import {
  getUsers,
  updateUserStatus,
  updateUserRole,
} from "../controllers/user.controller.js";
import { requireAdmin, requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

// Donation request routes (all under /api)
router.get("/requests", getRequests);
// Must be defined before "/requests/:id" so "my"/"all" are not treated as ids
router.get("/requests/my", requireAuth, getMyRequests);
// TODO: add volunteer/admin role middleware to this staff route later
router.get("/requests/all", requireAuth, getAllRequests);
// Staff status update (admin/volunteer). TODO: add role middleware later
router.patch("/requests/:id/status/manage", requireAuth, manageRequestStatus);
// Donor request actions (both are protected by the auth middleware)
router.patch("/requests/:id/status", requireAuth, updateRequestStatus);
router.patch("/requests/:id", requireAuth, updateRequest);
router.delete("/requests/:id", requireAuth, deleteRequest);
router.get("/requests/:id", getRequestById);
// TODO: Add JWT auth + role middleware to POST /requests later
router.post("/requests", createRequest);

// Admin user management routes (all under /api, admin session required)
router.get("/users", requireAdmin, getUsers);
router.patch("/users/:id/status", requireAdmin, updateUserStatus);
router.patch("/users/:id/role", requireAdmin, updateUserRole);

// Donor routes (placeholders, also under /api)
router.get("/donors", getDonors);
router.post("/donors", createDonor);

export default router;
