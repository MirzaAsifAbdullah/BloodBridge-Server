import crypto from "node:crypto";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

// Read one cookie value from the Cookie header.
const getCookie = (req, name) => {
  const cookieHeader = req.headers.cookie || "";
  const cookies = cookieHeader.split(";");

  for (const cookie of cookies) {
    const index = cookie.indexOf("=");
    if (index === -1) continue;

    const key = cookie.slice(0, index).trim();
    if (key === name) {
      return cookie.slice(index + 1).trim();
    }
  }

  return null;
};

// Better Auth signs its session cookie as "<token>.<signature>".
// Verify the signature with the shared BETTER_AUTH_SECRET and return the token.
const getSessionToken = (req) => {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) return null;

  const rawCookie =
    getCookie(req, "better-auth.session_token") ||
    getCookie(req, "__Secure-better-auth.session_token");

  if (!rawCookie) return null;

  try {
    const value = decodeURIComponent(rawCookie);
    const lastDot = value.lastIndexOf(".");
    if (lastDot <= 0) return null;

    const token = value.slice(0, lastDot);
    const signature = value.slice(lastDot + 1);

    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(token)
      .digest("base64");

    const signatureBuffer = Buffer.from(signature);
    const expectedBuffer = Buffer.from(expectedSignature);

    if (
      signatureBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(signatureBuffer, expectedBuffer)
    ) {
      return null;
    }

    return token;
  } catch {
    return null;
  }
};

// Load the Better Auth session + user from MongoDB.
const getCurrentUser = async (req) => {
  const token = getSessionToken(req);
  if (!token) return null;

  const session = await db.collection("session").findOne({ token });
  if (!session) return null;

  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    return null;
  }

  let user = await db.collection("user").findOne({ _id: session.userId });

  // Fallback in case a session stores userId as a string.
  if (!user && typeof session.userId === "string" && ObjectId.isValid(session.userId)) {
    user = await db.collection("user").findOne({ _id: new ObjectId(session.userId) });
  }

  if (!user) return null;

  return { user, session };
};

// Shared session check used by requireAuth and requireAdmin.
const verifyRequestUser = async (req, res, { adminOnly = false } = {}) => {
  if (!process.env.BETTER_AUTH_SECRET) {
    console.error("BETTER_AUTH_SECRET is missing in backend .env");
    res.status(500).json({ message: "Server auth configuration error" });
    return false;
  }

  const current = await getCurrentUser(req);

  if (!current) {
    res.status(401).json({ message: "Please sign in to continue" });
    return false;
  }

  const { user, session } = current;

  if (user.blocked === true) {
    res.status(403).json({ message: "Your account is blocked" });
    return false;
  }

  if (adminOnly && user.role !== "admin") {
    res.status(403).json({ message: "Admin access required" });
    return false;
  }

  req.user = user;
  req.session = session;
  return true;
};

// Signed-in, non-blocked users can access their own data.
export const requireAuth = async (req, res, next) => {
  try {
    const verified = await verifyRequestUser(req, res);
    if (verified) next();
  } catch (error) {
    console.error("Auth middleware error:", error);
    return res.status(500).json({ message: "Failed to verify session" });
  }
};

// Only signed-in, non-blocked admins can use admin routes.
export const requireAdmin = async (req, res, next) => {
  try {
    const verified = await verifyRequestUser(req, res, { adminOnly: true });
    if (verified) next();
  } catch (error) {
    console.error("Admin auth middleware error:", error);
    return res.status(500).json({ message: "Failed to verify admin session" });
  }
};
