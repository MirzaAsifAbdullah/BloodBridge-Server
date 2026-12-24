import { Router } from "express";
import { sendChatbotMessage } from "../controllers/chatbot.controller.js";

const router = Router();

const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;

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

    return res.status(429).json({
      message: "Too many chatbot requests. Please try again later.",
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
