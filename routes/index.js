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
  optionalVerifyToken,
  verifyToken,
} from "../middleware/verifyToken.js";
import { verifyRole } from "../middleware/verifyRole.js";

const router = Router();

// ---------------------------------------------------------------------------
// Temporary JWT / role test routes
// ---------------------------------------------------------------------------
router.get("/test-auth", verifyToken, (req, res) => {
  return res.status(200).json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
    },
  });
});

router.get(
  "/test-auth/admin-only",
  verifyToken,
  verifyRole("admin"),
  (req, res) => {
    return res.status(200).json({
      message: "Admin access granted",
      role: req.user.role,
    });
  }
);

router.get(
  "/test-auth/volunteer-access",
  verifyToken,
  verifyRole("admin", "volunteer"),
  (req, res) => {
    return res.status(200).json({
      message: "Admin or volunteer access granted",
      role: req.user.role,
    });
  }
);

router.get(
  "/test-auth/donor-access",
  verifyToken,
  verifyRole("donor"),
  (req, res) => {
    return res.status(200).json({
      message: "Donor access granted",
      role: req.user.role,
    });
  }
);

// ---------------------------------------------------------------------------
// Donation request routes (all under /api)
// ---------------------------------------------------------------------------
// Public: only pending donation requests are listed.
router.get("/requests", getRequests);

// Must be defined before "/requests/:id" so "my"/"all" are not treated as ids.
// Any valid role can see their own/assigned requests, scoped in the controller.
router.get(
  "/requests/my",
  verifyToken,
  verifyRole("donor", "admin", "volunteer"),
  getMyRequests
);

// Staff only: admin/volunteer can view every donation request.
router.get(
  "/requests/all",
  verifyToken,
  verifyRole("admin", "volunteer"),
  getAllRequests
);

// Signed-in donors/admins/volunteers can accept a pending request atomically.
router.patch(
  "/requests/:id/accept",
  verifyToken,
  verifyRole("donor", "admin", "volunteer"),
  acceptRequest
);

// Staff status update (admin/volunteer).
router.patch(
  "/requests/:id/status/manage",
  verifyToken,
  verifyRole("admin", "volunteer"),
  manageRequestStatus
);

// Owner/assigned-donor actions. The role must be valid and the controller
// checks that this specific request belongs to the user (or is assigned to
// them), so changing the request ID in the URL cannot bypass ownership.
router.patch(
  "/requests/:id/status",
  verifyToken,
  verifyRole("donor", "admin", "volunteer"),
  updateRequestStatus
);
router.patch(
  "/requests/:id",
  verifyToken,
  verifyRole("donor", "admin", "volunteer"),
  updateRequest
);
router.delete(
  "/requests/:id",
  verifyToken,
  verifyRole("donor", "admin", "volunteer"),
  deleteRequest
);

// Pending details are public; other statuses are private and checked in the
// controller using the optional JWT user.
router.get("/requests/:id", optionalVerifyToken, getRequestById);

// Existing donor and volunteer dashboards both create requests.
router.post(
  "/requests",
  verifyToken,
  verifyRole("donor", "volunteer"),
  createRequest
);

// ---------------------------------------------------------------------------
// Admin user management routes (all under /api)
// ---------------------------------------------------------------------------
router.get("/users", verifyToken, verifyRole("admin"), getUsers);
router.patch(
  "/users/:id/status",
  verifyToken,
  verifyRole("admin"),
  updateUserStatus
);
router.patch(
  "/users/:id/role",
  verifyToken,
  verifyRole("admin"),
  updateUserRole
);

// ---------------------------------------------------------------------------
// Donor routes (public donor directory)
// ---------------------------------------------------------------------------
router.get("/donors", getDonors);
router.get("/donors/:id", getDonorById);
// Placeholder write route is restricted to admins.
router.post("/donors", verifyToken, verifyRole("admin"), createDonor);

export default router;
