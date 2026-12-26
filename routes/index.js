import express, { Router } from "express";
import chatbotRoutes from "./chatbot.routes.js";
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
  getDonorDetailsById,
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
import { getAdminDashboardStats } from "../controllers/admin.controller.js";
import { getVolunteerDashboardStats } from "../controllers/volunteer.controller.js";
import { getDonorDashboard } from "../controllers/donorDashboard.controller.js";
import {
  getDonationHistory,
  getDonationStatus,
  handleCancelCallback,
  handleFailCallback,
  handleIpn,
  handleSuccessCallback,
  initiateDonation,
} from "../controllers/donation.controller.js";

const router = Router();
const sslCallbackBodyParser = express.urlencoded({ extended: false });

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

router.get("/requests", getRequests);

router.get(
  "/requests/my",
  verifyToken,
  verifyRole("donor", "admin", "volunteer"),
  getMyRequests
);

router.get(
  "/requests/all",
  verifyToken,
  verifyRole("admin", "volunteer"),
  getAllRequests
);

router.patch(
  "/requests/:id/accept",
  verifyToken,
  verifyRole("donor", "admin", "volunteer"),
  acceptRequest
);

router.patch(
  "/requests/:id/status/manage",
  verifyToken,
  verifyRole("admin", "volunteer"),
  manageRequestStatus
);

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

router.get("/requests/:id", optionalVerifyToken, getRequestById);

router.post(
  "/requests",
  verifyToken,
  verifyRole("donor", "volunteer"),
  createRequest
);

router.get(
  "/admin/dashboard/stats",
  verifyToken,
  verifyRole("admin"),
  getAdminDashboardStats
);

router.get(
  "/volunteer/dashboard/stats",
  verifyToken,
  verifyRole("volunteer"),
  getVolunteerDashboardStats
);

router.get(
  "/donor/dashboard",
  verifyToken,
  verifyRole("donor"),
  getDonorDashboard
);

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

router.post(
  "/donations/initiate",
  verifyToken,
  verifyRole("admin", "volunteer", "donor"),
  initiateDonation
);
router.get(
  "/donations/history",
  verifyToken,
  verifyRole("admin", "volunteer", "donor"),
  getDonationHistory
);
router.get(
  "/donations/status/:transactionId",
  verifyToken,
  verifyRole("admin", "volunteer", "donor"),
  getDonationStatus
);

router.post(
  "/donations/callback/success",
  sslCallbackBodyParser,
  handleSuccessCallback
);
router.post(
  "/donations/callback/fail",
  sslCallbackBodyParser,
  handleFailCallback
);
router.post(
  "/donations/callback/cancel",
  sslCallbackBodyParser,
  handleCancelCallback
);
router.post(
  "/donations/callback/ipn",
  sslCallbackBodyParser,
  handleIpn
);

router.get("/donors", getDonors);
router.get("/donors/:id/details", getDonorDetailsById);
router.get("/donors/:id", getDonorById);
router.post("/donors", verifyToken, verifyRole("admin"), createDonor);

router.use("/chatbot", chatbotRoutes);

export default router;
