import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

const normalizeRole = (role) =>
  typeof role === "string" ? role.trim().toLowerCase() : "";

// Role authorization middleware.
// Usage: verifyRole("admin"), verifyRole("admin", "volunteer"), etc.
// The role is always loaded from MongoDB using the verified JWT user ID.
export const verifyRole = (...allowedRoles) => {
  const allowed = [
    ...new Set(allowedRoles.map(normalizeRole).filter(Boolean)),
  ];

  return async (req, res, next) => {
    try {
      const userId = req.user?._id || req.auth?.userId;

      if (!userId) {
        return res
          .status(401)
          .json({ message: "Authentication required. Please sign in." });
      }

      const userIdString = String(userId);

      if (!ObjectId.isValid(userIdString)) {
        return res.status(401).json({ message: "Invalid authenticated user" });
      }

      const user = await db.collection("user").findOne({
        _id: new ObjectId(userIdString),
      });

      if (!user) {
        return res.status(401).json({ message: "Authenticated user not found" });
      }

      if (user.blocked === true) {
        return res.status(403).json({ message: "Your account is blocked" });
      }

      // Never trust a role from the token claims, body, query, or headers.
      const actualRole = normalizeRole(user.role);

      if (!allowed.includes(actualRole)) {
        return res.status(403).json({
          message: "You do not have permission to access this resource",
        });
      }

      const id = user._id.toString();

      req.user = {
        _id: user._id,
        id,
        name: user.name || "",
        email: user.email || "",
        role: actualRole,
        blocked: false,
      };
      req.auth = { userId: id };

      return next();
    } catch (error) {
      console.error("Role verification middleware error:", error);
      return res.status(500).json({ message: "Failed to verify user role" });
    }
  };
};
