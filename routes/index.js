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
  acceptRequest,
  createRequest,
} from "../controllers/request.controller.js";
import {
  getDonors,
  getDonorById,
  createDonor,
} from "../controllers/donor.controller.js";
import {
  getUsers,
  updateUserStatus,
  updateUserRole,
} from "../controllers/user.controller.js";
import {
  optionalAuth,
  requireAdmin,
  requireAuth,
  requireRoles,
} from "../middleware/auth.middleware.js";

const router = Router();

// Donation request routes (all under /api)
// Public: only pending donation requests are listed.
router.get("/requests", getRequests);
// Must be defined before "/requests/:id" so "my"/"all" are not treated as ids
router.get("/requests/my", requireAuth, getMyRequests);
// Staff only: admin/volunteer can view every donation request.
router.get(
  "/requests/all",
  requireRoles("admin", "volunteer"),
  getAllRequests
);
// Signed-in donors/admins/volunteers can accept a pending request atomically.
router.patch(
  "/requests/:id/accept",
  requireRoles("donor", "admin", "volunteer"),
  acceptRequest
);
// Staff status update (admin/volunteer).
router.patch(
  "/requests/:id/status/manage",
  requireRoles("admin", "volunteer"),
  manageRequestStatus
);
// Donor request actions (protected by the auth middleware)
router.patch("/requests/:id/status", requireAuth, updateRequestStatus);
router.patch("/requests/:id", requireAuth, updateRequest);
router.delete("/requests/:id", requireAuth, deleteRequest);
router.get("/requests/:id", optionalAuth, getRequestById);
// TODO: Add JWT auth + role middleware to POST /requests later
router.post("/requests", createRequest);

// Admin user management routes (all under /api, admin session required)
router.get("/users", requireAdmin, getUsers);
router.patch("/users/:id/status", requireAdmin, updateUserStatus);
router.patch("/users/:id/role", requireAdmin, updateUserRole);

// Donor routes (public donor directory, also under /api)
router.get("/donors", getDonors);
router.get("/donors/:id", getDonorById);
// TODO: create donor route is still a placeholder
router.post("/donors", createDonor);

export default router;
