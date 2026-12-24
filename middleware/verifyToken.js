import "dotenv/config";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

// These values must match the Better Auth JWT plugin configuration in the frontend.
const normalizeUrl = (value) => String(value || "").trim().replace(/\/+$/, "");

const authBaseUrl = normalizeUrl(
  process.env.BETTER_AUTH_URL ||
    process.env.CLIENT_URL ||
    "http://localhost:3000"
);
const jwtIssuer = normalizeUrl(process.env.JWT_ISSUER || authBaseUrl);
const jwtAudience = process.env.JWT_AUDIENCE || "bloodbridge-api";
const jwtAlgorithm = process.env.JWT_ALGORITHM || "EdDSA";
const jwksUrl =
  process.env.JWT_JWKS_URL || `${authBaseUrl}/api/auth/jwks`;

// createRemoteJWKSet caches public keys and handles key rotation automatically.
const JWKS = createRemoteJWKSet(new URL(jwksUrl));

// Keep a small, safe user object on req.user. Never attach auth/session secrets.
const toRequestUser = (user) => {
  const id = user._id.toString();

  return {
    _id: user._id,
    id,
    name: user.name || "",
    email: user.email || "",
    role:
      typeof user.role === "string" ? user.role.trim().toLowerCase() : "",
    blocked: user.blocked === true,
  };
};

const getUserById = async (userId) => {
  if (!ObjectId.isValid(userId)) return null;

  const user = await db
    .collection("user")
    .findOne({ _id: new ObjectId(userId) });

  return user ? toRequestUser(user) : null;
};

const getBearerToken = (req) => {
  const header = req.headers.authorization;

  if (typeof header !== "string") return null;

  // Accept only a single "Bearer TOKEN" value.
  const match = /^Bearer ([^\s]+)$/.exec(header.trim());
  return match ? match[1] : null;
};

const verifyAndLoadUser = async (token) => {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer: jwtIssuer,
    audience: jwtAudience,
    algorithms: [jwtAlgorithm],
    requiredClaims: ["sub", "exp", "iss", "aud"],
  });

  // The user ID always comes from the verified JWT "sub" claim.
  if (typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) {
    return null;
  }

  return getUserById(payload.sub);
};

// Protected routes: a valid Bearer JWT is required.
export const verifyToken = async (req, res, next) => {
  try {
    const token = getBearerToken(req);

    if (!token) {
      return res
        .status(401)
        .json({ message: "Authentication required. Please provide a valid Bearer token." });
    }

    let user;

    try {
      user = await verifyAndLoadUser(token);
    } catch (error) {
      console.error("JWT verification failed:", error?.code || error?.message);
      return res
        .status(401)
        .json({ message: "Invalid or expired authentication token" });
    }

    if (!user) {
      return res
        .status(401)
        .json({ message: "Invalid or expired authentication token" });
    }

    if (user.blocked) {
      return res.status(403).json({ message: "Your account is blocked" });
    }

    req.user = user;
    req.auth = { userId: user.id };
    return next();
  } catch (error) {
    console.error("JWT authentication middleware error:", error);
    return res.status(401).json({ message: "Invalid or expired authentication token" });
  }
};

// Mixed public/private routes: attach the user when a valid Bearer token exists.
// Missing or invalid tokens are ignored here; the controller decides whether
// the requested resource is public or requires authentication.
export const optionalVerifyToken = async (req, res, next) => {
  try {
    const token = getBearerToken(req);

    if (!token) return next();

    const user = await verifyAndLoadUser(token).catch((error) => {
      console.error(
        "Optional JWT verification failed:",
        error?.code || error?.message
      );
      return null;
    });

    if (user?.blocked) {
      // Public pending requests remain viewable, but private requests must
      // return 403 for a valid token belonging to a blocked account.
      req.blockedUser = { id: user.id };
    } else if (user) {
      req.user = user;
      req.auth = { userId: user.id };
    }
  } catch (error) {
    console.error("Optional JWT authentication middleware error:", error);
  }

  return next();
};
