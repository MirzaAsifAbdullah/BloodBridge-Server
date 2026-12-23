import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

const VALID_STATUSES = ["active", "blocked"];
const VALID_ROLES = ["donor", "volunteer", "admin"];
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

// Convert a database user document to the shape the frontend expects.
const serializeUser = (user) => ({
  _id: user._id.toString(),
  name: user.name || "",
  email: user.email || "",
  image: user.image || "",
  role: user.role || "donor",
  status: user.blocked === true ? "blocked" : "active",
  createdAt: user.createdAt || null,
});

// GET /api/users?status=active|blocked&page=1&limit=10
// Admin only: list users with status filter and pagination.
export const getUsers = async (req, res) => {
  try {
    const statusParam =
      typeof req.query.status === "string" ? req.query.status.trim().toLowerCase() : "active";

    if (!VALID_STATUSES.includes(statusParam)) {
      return res
        .status(400)
        .json({ message: "Status must be active or blocked" });
    }

    const parsedPage = Number.parseInt(String(req.query.page ?? "1"), 10);
    const parsedLimit = Number.parseInt(
      String(req.query.limit ?? String(DEFAULT_LIMIT)),
      10
    );

    const page = Number.isNaN(parsedPage) || parsedPage < 1 ? 1 : parsedPage;
    const limit =
      Number.isNaN(parsedLimit) || parsedLimit < 1
        ? DEFAULT_LIMIT
        : Math.min(parsedLimit, MAX_LIMIT);

    const filter =
      statusParam === "active"
        ? { blocked: { $ne: true } }
        : { blocked: true };

    const usersCollection = db.collection("user");

    const [documents, total] = await Promise.all([
      usersCollection
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      usersCollection.countDocuments(filter),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return res.status(200).json({
      users: documents.map(serializeUser),
      total,
      page,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error("Get users error:", error);
    return res.status(500).json({ message: "Failed to fetch users" });
  }
};

// PATCH /api/users/:id/status
// Admin only: block or unblock a user.
export const updateUserStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const rawStatus = req.body?.status;
    const status =
      typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : "";

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid user id" });
    }

    if (!VALID_STATUSES.includes(status)) {
      return res
        .status(400)
        .json({ message: "Status must be active or blocked" });
    }

    if (String(req.user._id) === id) {
      return res
        .status(400)
        .json({ message: "You cannot change your own account status" });
    }

    const usersCollection = db.collection("user");
    const targetUser = await usersCollection.findOne({ _id: new ObjectId(id) });

    if (!targetUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const blocked = status === "blocked";
    await usersCollection.updateOne(
      { _id: targetUser._id },
      { $set: { blocked, updatedAt: new Date() } }
    );

    const updatedUser = await usersCollection.findOne({
      _id: targetUser._id,
    });

    return res.status(200).json({
      message: blocked ? "User blocked successfully" : "User unblocked successfully",
      user: serializeUser(updatedUser),
    });
  } catch (error) {
    console.error("Update user status error:", error);
    return res.status(500).json({ message: "Failed to update user status" });
  }
};

// PATCH /api/users/:id/role
// Admin only: promote a donor/volunteer according to the allowed role flow.
export const updateUserRole = async (req, res) => {
  try {
    const { id } = req.params;
    const rawRole = req.body?.role;
    const role = typeof rawRole === "string" ? rawRole.trim().toLowerCase() : "";

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid user id" });
    }

    if (!VALID_ROLES.includes(role)) {
      return res
        .status(400)
        .json({ message: "Role must be donor, volunteer, or admin" });
    }

    if (String(req.user._id) === id) {
      return res
        .status(400)
        .json({ message: "You cannot change your own role" });
    }

    const usersCollection = db.collection("user");
    const targetUser = await usersCollection.findOne({ _id: new ObjectId(id) });

    if (!targetUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const currentRole = targetUser.role || "donor";

    if (currentRole === "admin") {
      return res.status(400).json({ message: "Admin role cannot be changed" });
    }

    if (currentRole === role) {
      return res.status(400).json({ message: `User is already ${role}` });
    }

    if (currentRole === "volunteer" && role !== "admin") {
      return res
        .status(400)
        .json({ message: "Volunteers can only be promoted to admin" });
    }

    // Donors can become volunteer or admin; volunteers can only become admin.
    await usersCollection.updateOne(
      { _id: targetUser._id },
      { $set: { role, updatedAt: new Date() } }
    );

    const updatedUser = await usersCollection.findOne({
      _id: targetUser._id,
    });

    return res.status(200).json({
      message: `User role updated to ${role}`,
      user: serializeUser(updatedUser),
    });
  } catch (error) {
    console.error("Update user role error:", error);
    return res.status(500).json({ message: "Failed to update user role" });
  }
};
