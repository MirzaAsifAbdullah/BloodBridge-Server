import "dotenv/config";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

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

const JWKS = createRemoteJWKSet(new URL(jwksUrl));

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

  if (typeof payload.sub !== "string" || !ObjectId.isValid(payload.sub)) {
    return null;
  }

  return getUserById(payload.sub);
};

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
