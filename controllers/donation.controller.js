import crypto from "node:crypto";
import { db } from "../config/db.js";
import {
  clientUrl,
  getSslCommerzClient,
  pendingExpiryMinutes,
  sslCallbackUrls,
} from "../config/sslcommerz.js";

const MIN_DONATION_AMOUNT = 10;
const MAX_DONATION_AMOUNT = 500000;
const MAX_MESSAGE_LENGTH = 500;
const MAX_RECONCILE_BATCH = 10;
const PAYMENT_STATUSES = ["pending", "success", "failed", "cancelled"];
const SUCCESS_GATEWAY_STATUSES = ["VALID", "VALIDATED"];
const FAILED_GATEWAY_STATUSES = ["FAILED", "EXPIRED", "UNATTEMPTED"];
const TERMINAL_GATEWAY_STATUSES = [
  ...SUCCESS_GATEWAY_STATUSES,
  ...FAILED_GATEWAY_STATUSES,
  "CANCELLED",
];

const donationsCollection = () => db.collection("donations");

let indexSetupPromise = null;

const ensureDonationIndexes = () => {
  if (!indexSetupPromise) {
    indexSetupPromise = Promise.all([
      donationsCollection().createIndex(
        { transactionId: 1 },
        { unique: true, name: "unique_donation_transaction_id" }
      ),
      donationsCollection().createIndex(
        { userId: 1, createdAt: -1 },
        { name: "donation_user_history" }
      ),
      donationsCollection().createIndex(
        { paymentStatus: 1, createdAt: 1 },
        { name: "donation_pending_reconciliation" }
      ),
    ]).catch((error) => {
      indexSetupPromise = null;
      throw error;
    });
  }

  return indexSetupPromise;
};

const cleanString = (value) => (typeof value === "string" ? value.trim() : "");

const normalizeStatus = (value) => cleanString(value).toUpperCase();

const toCents = (value) => {
  if (value === null || value === undefined || value === "") return null;

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;

  return Math.round(numeric * 100);
};

const generateTransactionId = () =>
  `BB-${Date.now()}-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

const parseDonationAmount = (rawAmount) => {
  let amount;

  if (typeof rawAmount === "number") {
    if (!Number.isFinite(rawAmount)) return null;
    amount = rawAmount;
  } else if (typeof rawAmount === "string") {
    const trimmed = rawAmount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
    amount = Number(trimmed);
  } else {
    return null;
  }

  if (
    !Number.isFinite(amount) ||
    amount < MIN_DONATION_AMOUNT ||
    amount > MAX_DONATION_AMOUNT
  ) {
    return null;
  }

  const cents = Math.round(amount * 100);
  if (Math.abs(cents / 100 - amount) > 1e-9) return null;

  return cents / 100;
};

const serializeDonation = (donation) => ({
  _id: donation._id ? String(donation._id) : undefined,
  transactionId: donation.transactionId,
  userId: donation.userId || "",
  userName: donation.userName || "",
  userEmail: donation.userEmail || "",
  userRole: donation.userRole || "",
  amount: Number(donation.amount),
  currency: donation.currency || "BDT",
  paymentMethod: donation.paymentMethod || "SSLCommerz",
  paymentStatus: PAYMENT_STATUSES.includes(donation.paymentStatus)
    ? donation.paymentStatus
    : "pending",
  message: donation.message || "",
  createdAt: donation.createdAt || null,
  updatedAt: donation.updatedAt || null,
});

const isDonationStale = (donation) => {
  if (!donation?.createdAt) return false;

  const createdAt = new Date(donation.createdAt).getTime();
  if (!Number.isFinite(createdAt)) return false;

  return Date.now() - createdAt >= pendingExpiryMinutes * 60 * 1000;
};

const redirectToPaymentResult = (res, outcome, transactionId) => {
  const path =
    outcome === "success"
      ? "/payment/success"
      : outcome === "cancelled"
        ? "/payment/cancelled"
        : "/payment/failed";
  const query = transactionId
    ? `?tran_id=${encodeURIComponent(transactionId)}`
    : "";

  return res.redirect(303, `${clientUrl}${path}${query}`);
};

const getOutcomeFromDonationStatus = (status, fallback = "failed") => {
  if (status === "success") return "success";
  if (status === "cancelled") return "cancelled";
  if (status === "failed") return "failed";
  return fallback;
};


const validateTransactionWithGateway = async (valId, donation) => {
  const cleanValId = cleanString(valId);

  if (!cleanValId) {
    return { outcome: "invalid", reason: "Missing validation ID" };
  }

  let sslcz;
  try {
    sslcz = getSslCommerzClient();
  } catch (error) {
    console.error("SSLCommerz client configuration error:", error.message);
    return {
      outcome: "retry",
      reason: "Payment gateway is not configured",
    };
  }

  let validation;
  try {
    validation = await sslcz.validate({ val_id: cleanValId });
  } catch (error) {
    console.error(
      "SSLCommerz validation request failed:",
      error?.code || error?.message
    );
    return {
      outcome: "retry",
      reason: "Payment validation service is unavailable",
    };
  }

  if (
    validation instanceof Error ||
    !validation ||
    typeof validation !== "object" ||
    Array.isArray(validation)
  ) {
    console.error(
      "SSLCommerz validation returned an invalid response:",
      validation instanceof Error ? validation.message : typeof validation
    );
    return {
      outcome: "retry",
      reason: "Payment validation service is unavailable",
    };
  }

  const gatewayStatus = normalizeStatus(validation.status);

  if (!SUCCESS_GATEWAY_STATUSES.includes(gatewayStatus)) {
    return {
      outcome: "invalid",
      reason: `SSLCommerz validation status: ${gatewayStatus || "unknown"}`,
      gatewayStatus,
    };
  }

  if (cleanString(validation.tran_id) !== donation.transactionId) {
    return {
      outcome: "invalid",
      reason: "Transaction ID mismatch in SSLCommerz validation response",
      gatewayStatus,
    };
  }

  if (
    cleanString(validation.val_id) &&
    cleanString(validation.val_id) !== cleanValId
  ) {
    return {
      outcome: "invalid",
      reason: "Validation ID mismatch in SSLCommerz validation response",
      gatewayStatus,
    };
  }

  const currency = normalizeStatus(validation.currency);
  const currencyType = normalizeStatus(validation.currency_type);

  if (
    currency !== "BDT" ||
    (currencyType && currencyType !== "BDT")
  ) {
    return {
      outcome: "invalid",
      reason: "Currency mismatch in SSLCommerz validation response",
      gatewayStatus,
    };
  }

  const expectedCents = toCents(donation.amount);
  const actualCents = toCents(validation.amount);

  if (
    expectedCents === null ||
    actualCents === null ||
    expectedCents !== actualCents
  ) {
    return {
      outcome: "invalid",
      reason: "Amount mismatch in SSLCommerz validation response",
      gatewayStatus,
    };
  }

  const riskLevel = cleanString(String(validation.risk_level ?? ""));

  if (riskLevel !== "0") {
    return {
      outcome: "risky",
      reason:
        riskLevel === "1"
          ? "Payment was flagged as high risk by SSLCommerz"
          : "Payment risk level could not be verified",
      gatewayStatus,
      validation,
    };
  }

  return {
    outcome: "success",
    validation,
    gatewayStatus,
  };
};

const markDonationSuccess = async (transactionId, validation, valId) => {
  const now = new Date();

  await donationsCollection().updateOne(
    { transactionId, paymentStatus: { $ne: "success" } },
    {
      $set: {
        paymentStatus: "success",
        valId: cleanString(validation.val_id) || cleanString(valId),
        bankTranId: cleanString(validation.bank_tran_id),
        cardType: cleanString(validation.card_type),
        gatewayStatus: normalizeStatus(validation.status),
        gatewayRiskLevel: cleanString(String(validation.risk_level ?? "")),
        gatewayRiskTitle: cleanString(validation.risk_title),
        validatedAt: now,
        updatedAt: now,
        failureReason: "",
      },
    }
  );

  return donationsCollection().findOne({ transactionId });
};

const markDonationFailureIfPending = async (
  transactionId,
  paymentStatus,
  failureReason,
  extraFields = {}
) => {
  const now = new Date();

  await donationsCollection().updateOne(
    { transactionId, paymentStatus: "pending" },
    {
      $set: {
        paymentStatus: paymentStatus === "cancelled" ? "cancelled" : "failed",
        failureReason: failureReason || "",
        updatedAt: now,
        ...extraFields,
      },
    }
  );

  return donationsCollection().findOne({ transactionId });
};

const applyVerifiedSuccess = async (donation, valId) => {
  if (donation.paymentStatus === "success") {
    return { outcome: "success", donation, retryable: false };
  }

  const verification = await validateTransactionWithGateway(valId, donation);

  if (verification.outcome === "success") {
    const updated = await markDonationSuccess(
      donation.transactionId,
      verification.validation,
      valId
    );
    return {
      outcome: "success",
      donation: updated || donation,
      retryable: false,
    };
  }

  if (verification.outcome === "risky") {
    const updated = await markDonationFailureIfPending(
      donation.transactionId,
      "failed",
      verification.reason,
      {
        gatewayStatus: verification.gatewayStatus || "",
        gatewayRiskLevel: cleanString(
          String(verification.validation?.risk_level ?? "")
        ),
        gatewayRiskTitle: cleanString(verification.validation?.risk_title),
      }
    );
    return {
      outcome: "failed",
      donation: updated || donation,
      retryable: false,
      reason: verification.reason,
    };
  }

  return {
    outcome: "invalid",
    donation,
    retryable: verification.outcome === "retry",
    reason: verification.reason,
  };
};

const queryGatewayTransaction = async (donation) => {
  const sslcz = getSslCommerzClient();
  let response;

  try {
    response = await sslcz.transactionQueryByTransactionId({
      tran_id: donation.transactionId,
    });
  } catch (error) {
    throw new Error(
      `SSLCommerz transaction query failed: ${error?.message || "unknown error"}`
    );
  }

  if (response instanceof Error) {
    throw new Error(
      `SSLCommerz transaction query failed: ${response.message || "network error"}`
    );
  }

  if (
    !response ||
    typeof response !== "object" ||
    Array.isArray(response)
  ) {
    throw new Error("SSLCommerz transaction query returned an invalid response");
  }

  const apiConnect = normalizeStatus(response.APIConnect);

  if (apiConnect !== "DONE") {
    throw new Error(
      `SSLCommerz transaction query was not successful: ${apiConnect || "unknown"}`
    );
  }

  const elements = Array.isArray(response.element)
    ? response.element.filter(
        (element) =>
          element &&
          typeof element === "object" &&
          (!element.tran_id ||
            cleanString(element.tran_id) === donation.transactionId)
      )
    : [];

  return { response, elements };
};

const reconcileDonationWithGateway = async (
  donation,
  { fallbackStatus = "auto", callbackValId = "" } = {}
) => {
  if (!donation || donation.paymentStatus !== "pending") {
    return { donation, gatewayError: false };
  }

  if (callbackValId) {
    const applied = await applyVerifiedSuccess(donation, callbackValId);
    if (
      applied.outcome === "success" ||
      applied.outcome === "failed"
    ) {
      return { donation: applied.donation, gatewayError: false };
    }
    if (applied.retryable) {
      return { donation, gatewayError: true };
    }
  }

  let queryResult;
  try {
    queryResult = await queryGatewayTransaction(donation);
  } catch (error) {
    console.error(
      "SSLCommerz reconciliation query failed:",
      error?.message || error
    );
    return { donation, gatewayError: true };
  }

  const { elements } = queryResult;
  const statuses = elements
    .map((element) => normalizeStatus(element.status))
    .filter(Boolean);
  const successfulElements = elements.filter((element) =>
    SUCCESS_GATEWAY_STATUSES.includes(normalizeStatus(element.status))
  );

  for (const element of successfulElements) {
    const valId = cleanString(element.val_id);
    if (!valId) continue;

    const applied = await applyVerifiedSuccess(donation, valId);
    if (
      applied.outcome === "success" ||
      applied.outcome === "failed"
    ) {
      return { donation: applied.donation, gatewayError: false };
    }
    if (applied.retryable) {
      return { donation, gatewayError: true };
    }
  }

  if (successfulElements.length > 0) {
    return { donation, gatewayError: false };
  }

  if (statuses.includes("PENDING")) {
    return { donation, gatewayError: false };
  }

  const latest = await donationsCollection().findOne({
    transactionId: donation.transactionId,
  });

  if (!latest || latest.paymentStatus !== "pending") {
    return { donation: latest || donation, gatewayError: false };
  }

  if (elements.length === 0 || statuses.length === 0) {
    const resolvedStatus =
      fallbackStatus === "cancelled" ? "cancelled" : "failed";
    const updated = await markDonationFailureIfPending(
      donation.transactionId,
      resolvedStatus,
      "Payment was not completed and has expired."
    );
    return { donation: updated || donation, gatewayError: false };
  }

  const hasOnlyTerminalStatuses = statuses.every((status) =>
    TERMINAL_GATEWAY_STATUSES.includes(status)
  );

  if (!hasOnlyTerminalStatuses) {
    return { donation, gatewayError: false };
  }

  let resolvedStatus;

  if (fallbackStatus === "auto") {
    resolvedStatus = statuses.includes("CANCELLED") ? "cancelled" : "failed";
  } else {
    resolvedStatus = fallbackStatus === "cancelled" ? "cancelled" : "failed";
  }

  const updated = await markDonationFailureIfPending(
    donation.transactionId,
    resolvedStatus,
    "Payment was not completed."
  );

  return { donation: updated || donation, gatewayError: false };
};

const reconcileStalePendingDonations = async (scopeFilter = {}) => {
  const cutoff = new Date(
    Date.now() - pendingExpiryMinutes * 60 * 1000
  );

  const staleDonations = await donationsCollection()
    .find({
      ...scopeFilter,
      paymentStatus: "pending",
      createdAt: { $lte: cutoff },
    })
    .sort({ createdAt: 1 })
    .limit(MAX_RECONCILE_BATCH)
    .toArray();

  if (staleDonations.length === 0) return;

  await Promise.allSettled(
    staleDonations.map((donation) =>
      reconcileDonationWithGateway(donation, { fallbackStatus: "auto" })
    )
  );
};


export const initiateDonation = async (req, res) => {
  try {
    const user = req.user;

    if (!user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const body = req.body || {};
    const amount = parseDonationAmount(body.amount);

    if (amount === null) {
      return res.status(400).json({
        message: `Amount must be a valid number between ${MIN_DONATION_AMOUNT} and ${MAX_DONATION_AMOUNT} BDT with up to 2 decimal places`,
      });
    }

    if (body.message !== undefined && typeof body.message !== "string") {
      return res.status(400).json({ message: "Message must be text" });
    }

    const message = cleanString(body.message);

    if (message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        message: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer`,
      });
    }

    await ensureDonationIndexes();

    const now = new Date();
    let transactionId = "";
    let inserted = false;

    for (let attempt = 0; attempt < 3 && !inserted; attempt += 1) {
      transactionId = generateTransactionId();

      try {
        await donationsCollection().insertOne({
          userId: user.id,
          userName: user.name || "",
          userEmail: user.email || "",
          userRole: user.role || "",
          amount,
          currency: "BDT",
          transactionId,
          paymentMethod: "SSLCommerz",
          paymentStatus: "pending",
          message,
          createdAt: now,
          updatedAt: now,
        });
        inserted = true;
      } catch (error) {
        if (error?.code === 11000) continue;
        throw error;
      }
    }

    if (!inserted) {
      return res
        .status(500)
        .json({ message: "Failed to create a unique donation transaction" });
    }

    let sslcz;
    try {
      sslcz = getSslCommerzClient();
    } catch (error) {
      console.error("SSLCommerz configuration error:", error.message);
      await markDonationFailureIfPending(
        transactionId,
        "failed",
        "Payment gateway is not configured"
      );
      return res
        .status(502)
        .json({ message: "Unable to start payment. Please try again later." });
    }

    const sslData = {
      total_amount: amount,
      currency: "BDT",
      tran_id: transactionId,
      success_url: sslCallbackUrls.success,
      fail_url: sslCallbackUrls.fail,
      cancel_url: sslCallbackUrls.cancel,
      ipn_url: sslCallbackUrls.ipn,
      shipping_method: "NO",
      num_of_item: 1,
      product_name: "BloodBridge Donation",
      product_category: "Donation",
      product_profile: "general",
      cus_name: user.name || "BloodBridge User",
      cus_email: user.email || "donor@bloodbridge.local",
      cus_add1: "N/A",
      cus_add2: "N/A",
      cus_city: "Dhaka",
      cus_state: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
      cus_phone: "01700000000",
      ship_name: user.name || "BloodBridge User",
      ship_add1: "N/A",
      ship_add2: "N/A",
      ship_city: "Dhaka",
      ship_state: "Dhaka",
      ship_postcode: "1000",
      ship_country: "Bangladesh",
    };

    let gatewayResponse;
    try {
      gatewayResponse = await sslcz.init(sslData);
    } catch (error) {
      gatewayResponse = error;
    }

    const gatewayFailed =
      gatewayResponse instanceof Error ||
      !gatewayResponse ||
      typeof gatewayResponse !== "object" ||
      Array.isArray(gatewayResponse);
    const gatewayStatus = gatewayFailed
      ? ""
      : normalizeStatus(gatewayResponse.status);
    const gatewayPageUrl =
      !gatewayFailed && typeof gatewayResponse.GatewayPageURL === "string"
        ? gatewayResponse.GatewayPageURL.trim()
        : "";

    let hasValidGatewayUrl = false;
    try {
      const parsedUrl = new URL(gatewayPageUrl);
      hasValidGatewayUrl =
        parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:";
    } catch {
      hasValidGatewayUrl = false;
    }

    if (gatewayStatus !== "SUCCESS" || !hasValidGatewayUrl) {
      const failureReason = gatewayFailed
        ? "SSLCommerz initialization request failed"
        : cleanString(gatewayResponse.failedreason) ||
          `SSLCommerz initialization failed (${gatewayStatus || "unknown"})`;

      console.error("SSLCommerz init failed:", failureReason);

      await markDonationFailureIfPending(
        transactionId,
        "failed",
        failureReason
      );

      return res.status(502).json({
        message: "Failed to initialize SSLCommerz payment. Please try again.",
      });
    }

    return res.status(201).json({
      gatewayUrl: gatewayPageUrl,
      transactionId,
    });
  } catch (error) {
    console.error("Initiate donation error:", error);
    return res
      .status(500)
      .json({ message: "Failed to initiate donation payment" });
  }
};

export const handleSuccessCallback = async (req, res) => {
  try {
    const payload = req.body || {};
    const transactionId = cleanString(payload.tran_id);

    if (!transactionId) {
      return redirectToPaymentResult(res, "failed");
    }

    const donation = await donationsCollection().findOne({ transactionId });

    if (!donation) {
      return redirectToPaymentResult(res, "failed");
    }

    if (donation.paymentStatus === "success") {
      return redirectToPaymentResult(res, "success", transactionId);
    }

    const applied = await applyVerifiedSuccess(
      donation,
      cleanString(payload.val_id)
    );

    const latest =
      (await donationsCollection().findOne({ transactionId })) || donation;

    if (applied.outcome === "success" || latest.paymentStatus === "success") {
      return redirectToPaymentResult(res, "success", transactionId);
    }

    return redirectToPaymentResult(
      res,
      getOutcomeFromDonationStatus(latest.paymentStatus, "failed"),
      transactionId
    );
  } catch (error) {
    console.error("SSLCommerz success callback error:", error);
    return redirectToPaymentResult(res, "failed");
  }
};

export const handleFailCallback = async (req, res) => {
  try {
    const payload = req.body || {};
    const transactionId = cleanString(payload.tran_id);

    if (!transactionId) {
      return redirectToPaymentResult(res, "failed");
    }

    const donation = await donationsCollection().findOne({ transactionId });

    if (!donation) {
      return redirectToPaymentResult(res, "failed");
    }

    if (donation.paymentStatus === "success") {
      return redirectToPaymentResult(res, "success", transactionId);
    }

    if (donation.paymentStatus !== "pending") {
      return redirectToPaymentResult(
        res,
        getOutcomeFromDonationStatus(donation.paymentStatus, "failed"),
        transactionId
      );
    }

    const { donation: reconciled } = await reconcileDonationWithGateway(
      donation,
      {
        fallbackStatus: "failed",
        callbackValId: cleanString(payload.val_id),
      }
    );

    const latest =
      reconciled ||
      (await donationsCollection().findOne({ transactionId })) ||
      donation;

    return redirectToPaymentResult(
      res,
      getOutcomeFromDonationStatus(latest.paymentStatus, "failed"),
      transactionId
    );
  } catch (error) {
    console.error("SSLCommerz fail callback error:", error);
    return redirectToPaymentResult(res, "failed");
  }
};

export const handleCancelCallback = async (req, res) => {
  try {
    const payload = req.body || {};
    const transactionId = cleanString(payload.tran_id);

    if (!transactionId) {
      return redirectToPaymentResult(res, "cancelled");
    }

    const donation = await donationsCollection().findOne({ transactionId });

    if (!donation) {
      return redirectToPaymentResult(res, "cancelled");
    }

    if (donation.paymentStatus === "success") {
      return redirectToPaymentResult(res, "success", transactionId);
    }

    if (donation.paymentStatus !== "pending") {
      return redirectToPaymentResult(
        res,
        getOutcomeFromDonationStatus(donation.paymentStatus, "cancelled"),
        transactionId
      );
    }

    const { donation: reconciled } = await reconcileDonationWithGateway(
      donation,
      {
        fallbackStatus: "cancelled",
        callbackValId: cleanString(payload.val_id),
      }
    );

    const latest =
      reconciled ||
      (await donationsCollection().findOne({ transactionId })) ||
      donation;

    return redirectToPaymentResult(
      res,
      getOutcomeFromDonationStatus(latest.paymentStatus, "cancelled"),
      transactionId
    );
  } catch (error) {
    console.error("SSLCommerz cancel callback error:", error);
    return redirectToPaymentResult(res, "cancelled");
  }
};

export const handleIpn = async (req, res) => {
  try {
    const payload = req.body || {};
    const transactionId = cleanString(payload.tran_id);

    if (!transactionId) {
      return res.status(400).send("Invalid transaction");
    }

    const donation = await donationsCollection().findOne({ transactionId });

    if (!donation) {
      return res.status(404).send("Donation not found");
    }

    if (donation.paymentStatus === "success") {
      return res.status(200).send("OK");
    }

    const ipnStatus = normalizeStatus(payload.status);
    const valId = cleanString(payload.val_id);

    if (
      ipnStatus === "VALID" ||
      ipnStatus === "VALIDATED" ||
      valId
    ) {
      const applied = await applyVerifiedSuccess(donation, valId);

      if (applied.outcome === "success" || applied.outcome === "failed") {
        return res.status(200).send("OK");
      }

      if (applied.retryable) {
        return res.status(503).send("Validation temporarily unavailable");
      }

      if (
        !FAILED_GATEWAY_STATUSES.includes(ipnStatus) &&
        ipnStatus !== "CANCELLED"
      ) {
        return res.status(200).send("OK");
      }
    }

    if (
      FAILED_GATEWAY_STATUSES.includes(ipnStatus) ||
      ipnStatus === "CANCELLED"
    ) {
      const fallbackStatus =
        ipnStatus === "CANCELLED" ? "cancelled" : "failed";
      const reconciled = await reconcileDonationWithGateway(donation, {
        fallbackStatus,
      });

      if (reconciled.gatewayError) {
        return res
          .status(503)
          .send("Gateway status check temporarily unavailable");
      }

      return res.status(200).send("OK");
    }

    return res.status(200).send("OK");
  } catch (error) {
    console.error("SSLCommerz IPN error:", error);
    return res.status(500).send("IPN processing failed");
  }
};

export const getDonationHistory = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    await ensureDonationIndexes();

    const scopeFilter =
      req.user.role === "admin" ? {} : { userId: req.user.id };

    await reconcileStalePendingDonations(scopeFilter);

    const donations = await donationsCollection()
      .find(scopeFilter)
      .sort({ createdAt: -1 })
      .toArray();

    return res.status(200).json({
      donations: donations.map(serializeDonation),
      total: donations.length,
    });
  } catch (error) {
    console.error("Get donation history error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donation history" });
  }
};

export const getDonationStatus = async (req, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const transactionId = cleanString(req.params.transactionId);

    if (!transactionId || transactionId.length > 80) {
      return res.status(400).json({ message: "Invalid transaction ID" });
    }

    await ensureDonationIndexes();

    const scopeFilter =
      req.user.role === "admin"
        ? { transactionId }
        : { transactionId, userId: req.user.id };

    let donation = await donationsCollection().findOne(scopeFilter);

    if (!donation) {
      return res.status(404).json({ message: "Donation not found" });
    }

    if (donation.paymentStatus === "pending" && isDonationStale(donation)) {
      await reconcileDonationWithGateway(donation, {
        fallbackStatus: "auto",
      });
      donation = await donationsCollection().findOne(scopeFilter);
    }

    if (!donation) {
      return res.status(404).json({ message: "Donation not found" });
    }

    return res.status(200).json({
      donation: serializeDonation(donation),
    });
  } catch (error) {
    console.error("Get donation status error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donation status" });
  }
};
