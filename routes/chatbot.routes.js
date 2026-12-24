import { Router } from "express";
import { sendChatbotMessage } from "../controllers/chatbot.controller.js";

const router = Router();

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const DEVELOPMENT_RATE_LIMIT_MAX_REQUESTS = 60;
const PRODUCTION_RATE_LIMIT_MAX_REQUESTS = 20;

const parsePositiveInteger = (value) => {
  if (typeof value !== "string" || !value.trim()) return null;

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const RATE_LIMIT_MAX_REQUESTS =
  parsePositiveInteger(process.env.CHATBOT_RATE_LIMIT_MAX_REQUESTS) ??
  (process.env.NODE_ENV === "production"
    ? PRODUCTION_RATE_LIMIT_MAX_REQUESTS
    : DEVELOPMENT_RATE_LIMIT_MAX_REQUESTS);

const rateLimitStore = new Map();

const getClientKey = (req) =>
  req.ip || req.socket?.remoteAddress || "unknown";

const chatbotRateLimiter = (req, res, next) => {
  const now = Date.now();
  const key = getClientKey(req);
  const existing = rateLimitStore.get(key);

  if (!existing || now >= existing.resetAt) {
    rateLimitStore.set(key, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return next();
  }

  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.resetAt - now) / 1000)
    );

    res.setHeader("Retry-After", String(retryAfterSeconds));

    const retryUnit = retryAfterSeconds === 1 ? "second" : "seconds";

    return res.status(429).json({
      message: `Too many chatbot requests. Please try again in ${retryAfterSeconds} ${retryUnit}.`,
    });
  }

  existing.count += 1;
  return next();
};

setInterval(() => {
  const now = Date.now();

  for (const [key, entry] of rateLimitStore.entries()) {
    if (now >= entry.resetAt) {
      rateLimitStore.delete(key);
    }
  }
}, RATE_LIMIT_WINDOW_MS).unref();

router.post("/", chatbotRateLimiter, sendChatbotMessage);

export default router;
