import "dotenv/config";
import SSLCommerzPayment from "sslcommerz-lts";

const normalizeUrl = (value) =>
  String(value || "").trim().replace(/\/+$/, "");

const parsePositiveInteger = (value, fallback) => {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

export const sslStoreId = String(process.env.SSL_STORE_ID || "").trim();
export const sslStorePassword = String(
  process.env.SSL_STORE_PASSWORD || ""
).trim();
export const sslIsLive =
  String(process.env.SSL_IS_LIVE || "false").trim().toLowerCase() === "true";

export const clientUrl = normalizeUrl(
  process.env.CLIENT_URL || "http://localhost:3000"
);
export const serverUrl = normalizeUrl(
  process.env.SERVER_URL || "http://localhost:5000"
);

export const pendingExpiryMinutes = parsePositiveInteger(
  process.env.PENDING_DONATION_EXPIRY_MINUTES,
  30
);

export const sslCallbackUrls = {
  success: `${serverUrl}/api/donations/callback/success`,
  fail: `${serverUrl}/api/donations/callback/fail`,
  cancel: `${serverUrl}/api/donations/callback/cancel`,
  ipn: `${serverUrl}/api/donations/callback/ipn`,
};

export const getSslCommerzClient = () => {
  if (!sslStoreId || !sslStorePassword) {
    throw new Error("SSLCommerz credentials are not configured");
  }

  return new SSLCommerzPayment(sslStoreId, sslStorePassword, sslIsLive);
};
