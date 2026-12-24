import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];
const REQUEST_STATUSES = ["pending", "in-progress", "done", "canceled"];
const REQUEST_REQUIRED_FIELDS = [
  "recipientName",
  "mobileNumber",
  "recipientDistrict",
  "recipientUpazila",
  "hospitalName",
  "fullAddress",
  "bloodGroup",
  "donationDate",
  "donationTime",
];
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

const clean = (value) =>
  typeof value === "string" ? value.trim() : value ?? "";

const serializeRequest = (request) => ({
  ...request,
  _id: request._id.toString(),
});

// Ownership is checked by user id or email so donors only change their own requests.
const isRequestOwner = (request, user) => {
  if (!request || !user) return false;

  const userId = String(user._id || "");
  if (request.requesterId && String(request.requesterId) === userId) {
    return true;
  }

  if (
    request.requesterEmail &&
    user.email &&
    request.requesterEmail.trim().toLowerCase() ===
      String(user.email).trim().toLowerCase()
  ) {
    return true;
  }

  return false;
};

const ALLOWED_DONOR_ROLES = ["donor", "admin", "volunteer"];

const getUserRole = (user) =>
  String(user?.role || "donor").trim().toLowerCase();

const isStaffUser = (user) => {
  const role = getUserRole(user);
  return role === "admin" || role === "volunteer";
};

// A request is assigned to a donor after they submit the "I Can Donate" form.
const isAssignedDonor = (request, user) => {
  if (!request?.donorInfo || !user?._id) return false;
  return String(request.donorInfo.donorId || "") === String(user._id);
};

const isPublicPendingRequest = (request) =>
  !!request && request.status === "pending";

// Public pending requests are visible to everyone. Every other status is
// private to the requester, assigned donor, admins, and volunteers.
const canViewRequest = (request, user) => {
  if (isPublicPendingRequest(request)) return true;
  if (!user) return false;

  return (
    isStaffUser(user) ||
    isRequestOwner(request, user) ||
    isAssignedDonor(request, user)
  );
};

// GET /api/requests?page=1&limit=9
// Public endpoint: returns paginated pending donation requests only.
// Accepted requests (in-progress/done/canceled) are private and never listed here.
export const getRequests = async (req, res) => {
  try {
    const parsedPage = Number.parseInt(String(req.query.page ?? "1"), 10);
    const parsedLimit = Number.parseInt(
      String(req.query.limit ?? "9"),
      10
    );

    const page = Number.isNaN(parsedPage) || parsedPage < 1 ? 1 : parsedPage;
    const limit =
      Number.isNaN(parsedLimit) || parsedLimit < 1
        ? 9
        : Math.min(parsedLimit, MAX_LIMIT);

    const requestsCollection = db.collection("donationRequests");
    const filter = { status: "pending" };
    const projection = {
      requesterId: 0,
      requesterEmail: 0,
      donorInfo: 0,
    };

    const [pendingRequests, total] = await Promise.all([
      requestsCollection
        .find(filter, { projection })
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      requestsCollection.countDocuments(filter),
    ]);

    // Convert MongoDB _id to a plain string for the frontend
    const requests = pendingRequests.map((request) => ({
      ...request,
      _id: request._id.toString(),
    }));

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return res.status(200).json({
      requests,
      total,
      page,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error("Get donation requests error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donation requests" });
  }
};

// GET /api/requests/my?status=all|pending|in-progress|done|canceled&page=1&limit=10
// Signed-in users only: returns requests created by the current user plus
// requests assigned to them after clicking "I Can Donate".
export const getMyRequests = async (req, res) => {
  try {
    const user = req.user;
    const statusParam =
      typeof req.query.status === "string"
        ? req.query.status.trim().toLowerCase()
        : "pending";

    if (statusParam !== "all" && !REQUEST_STATUSES.includes(statusParam)) {
      return res.status(400).json({
        message:
          "Status must be all, pending, in-progress, done, or canceled",
      });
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

    // Match the logged-in user's ID or email so users only see their own
    // requests, plus requests assigned to them after clicking "I Can Donate".
    const userId = String(user._id);
    const ownerFilters = [];

    if (user.email) {
      ownerFilters.push({ requesterEmail: user.email });
    }

    if (ObjectId.isValid(userId)) {
      ownerFilters.push(
        { requesterId: userId },
        { requesterId: new ObjectId(userId) }
      );
    } else {
      ownerFilters.push({ requesterId: userId });
    }

    ownerFilters.push({ "donorInfo.donorId": userId });

    const filter = {
      ...(statusParam === "all" ? {} : { status: statusParam }),
      $or: ownerFilters,
    };

    const requestsCollection = db.collection("donationRequests");

    const [documents, total] = await Promise.all([
      requestsCollection
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      requestsCollection.countDocuments(filter),
    ]);

    const requests = documents.map(serializeRequest);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return res.status(200).json({
      requests,
      total,
      page,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error("Get my donation requests error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch your donation requests" });
  }
};

// GET /api/requests/all?status=all|pending|in-progress|done|canceled&page=1&limit=10
// Signed-in staff (admin/volunteer) listing of every donation request.
export const getAllRequests = async (req, res) => {
  try {
    const statusParam =
      typeof req.query.status === "string"
        ? req.query.status.trim().toLowerCase()
        : "all";

    if (statusParam !== "all" && !REQUEST_STATUSES.includes(statusParam)) {
      return res.status(400).json({
        message:
          "Status must be all, pending, in-progress, done, or canceled",
      });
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

    const filter = statusParam === "all" ? {} : { status: statusParam };
    const requestsCollection = db.collection("donationRequests");

    const [documents, total] = await Promise.all([
      requestsCollection
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .toArray(),
      requestsCollection.countDocuments(filter),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return res.status(200).json({
      requests: documents.map(serializeRequest),
      total,
      page,
      limit,
      totalPages,
    });
  } catch (error) {
    console.error("Get all donation requests error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donation requests" });
  }
};

// PATCH /api/requests/:id/status/manage
// Staff (admin/volunteer) status update for any donation request.
// Only updates the status fields so existing donorInfo is preserved.
export const manageRequestStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const rawStatus = req.body?.status;
    const status =
      typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : "";

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request id" });
    }

    if (!REQUEST_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Status must be pending, in-progress, done, or canceled",
      });
    }

    const collection = db.collection("donationRequests");
    const request = await collection.findOne({ _id: new ObjectId(id) });

    if (!request) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    await collection.updateOne(
      { _id: request._id },
      { $set: { status, updatedAt: new Date() } }
    );

    const updatedRequest = await collection.findOne({ _id: request._id });

    return res.status(200).json({
      message: "Donation request status updated successfully",
      request: serializeRequest(updatedRequest),
    });
  } catch (error) {
    console.error("Manage donation request status error:", error);
    return res
      .status(500)
      .json({ message: "Failed to update donation request status" });
  }
};

// PATCH /api/requests/:id/status
// Signed-in owners only: change their request status (used for done/cancel actions).
export const updateRequestStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const rawStatus = req.body?.status;
    const status =
      typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : "";

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request id" });
    }

    if (!REQUEST_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Status must be pending, in-progress, done, or canceled",
      });
    }

    const collection = db.collection("donationRequests");
    const request = await collection.findOne({ _id: new ObjectId(id) });

    if (!request) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    const isOwner = isRequestOwner(request, req.user);
    const isAssigned = isAssignedDonor(request, req.user);

    if (!isOwner && !isAssigned) {
      return res.status(403).json({
        message: "You can only update your own or assigned donation requests",
      });
    }

    // Assigned donors can mark the donation as done or canceled, while owners
    // keep all existing status actions.
    if (!isOwner && !["done", "canceled"].includes(status)) {
      return res.status(403).json({
        message: "Assigned donors can only mark requests as done or canceled",
      });
    }

    // Only status fields are updated so donorInfo remains stored on the request.
    await collection.updateOne(
      { _id: request._id },
      { $set: { status, updatedAt: new Date() } }
    );

    const updatedRequest = await collection.findOne({ _id: request._id });

    return res.status(200).json({
      message: "Donation request status updated successfully",
      request: serializeRequest(updatedRequest),
    });
  } catch (error) {
    console.error("Update donation request status error:", error);
    return res
      .status(500)
      .json({ message: "Failed to update donation request status" });
  }
};

// PATCH /api/requests/:id
// Signed-in owners only: edit the details of their own donation request.
export const updateRequest = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request id" });
    }

    const collection = db.collection("donationRequests");
    const existingRequest = await collection.findOne({ _id: new ObjectId(id) });

    if (!existingRequest) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    if (!isRequestOwner(existingRequest, req.user)) {
      return res
        .status(403)
        .json({ message: "You can only edit your own donation requests" });
    }

    const body = req.body || {};
    const requestData = {
      recipientName: clean(body.recipientName),
      mobileNumber: clean(body.mobileNumber),
      recipientDistrict: clean(body.recipientDistrict),
      recipientUpazila: clean(body.recipientUpazila),
      hospitalName: clean(body.hospitalName),
      fullAddress: clean(body.fullAddress),
      bloodGroup: clean(body.bloodGroup),
      donationDate: clean(body.donationDate),
      donationTime: clean(body.donationTime),
      requestMessage: clean(body.requestMessage),
    };

    const missingField = REQUEST_REQUIRED_FIELDS.find(
      (field) => !requestData[field]
    );
    if (missingField) {
      return res
        .status(400)
        .json({ message: `Missing required field: ${missingField}` });
    }

    if (!BLOOD_GROUPS.includes(requestData.bloodGroup)) {
      return res.status(400).json({ message: "Invalid blood group" });
    }

    await collection.updateOne(
      { _id: existingRequest._id },
      { $set: { ...requestData, updatedAt: new Date() } }
    );

    const updatedRequest = await collection.findOne({
      _id: existingRequest._id,
    });

    return res.status(200).json({
      message: "Donation request updated successfully",
      request: serializeRequest(updatedRequest),
    });
  } catch (error) {
    console.error("Update donation request error:", error);
    return res
      .status(500)
      .json({ message: "Failed to update donation request" });
  }
};

// DELETE /api/requests/:id
// Signed-in owners only: delete their own donation request.
export const deleteRequest = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request id" });
    }

    const collection = db.collection("donationRequests");
    const request = await collection.findOne({ _id: new ObjectId(id) });

    if (!request) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    if (!isRequestOwner(request, req.user)) {
      return res
        .status(403)
        .json({ message: "You can only delete your own donation requests" });
    }

    await collection.deleteOne({ _id: request._id });

    return res
      .status(200)
      .json({ message: "Donation request deleted successfully" });
  } catch (error) {
    console.error("Delete donation request error:", error);
    return res
      .status(500)
      .json({ message: "Failed to delete donation request" });
  }
};

// GET /api/requests/:id
// Pending requests are public. In-progress/done/canceled requests are only
// returned to the requester, assigned donor, admin, or volunteer.
export const getRequestById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request id" });
    }

    const request = await db
      .collection("donationRequests")
      .findOne({ _id: new ObjectId(id) });

    if (!request) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    const user = req.user || null;

    if (!isPublicPendingRequest(request) && req.blockedUser) {
      return res.status(403).json({ message: "Your account is blocked" });
    }

    if (!canViewRequest(request, user)) {
      if (!user) {
        return res
          .status(401)
          .json({ message: "Please sign in to view this donation request" });
      }

      return res.status(403).json({
        message: "You do not have permission to view this donation request",
      });
    }

    const serializedRequest = serializeRequest(request);
    const hasFullAccess = !!(
      user &&
      (isStaffUser(user) ||
        isRequestOwner(request, user) ||
        isAssignedDonor(request, user))
    );

    // Keep donor contact details private for anyone who is not an authorized
    // viewer, and hide requester email from logged-out public views.
    if (!hasFullAccess) {
      delete serializedRequest.requesterId;
      delete serializedRequest.donorInfo;
      if (!user) delete serializedRequest.requesterEmail;
    } else {
      delete serializedRequest.requesterId;
    }

    return res.status(200).json({
      request: serializedRequest,
    });
  } catch (error) {
    console.error("Get donation request error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donation request" });
  }
};

// PATCH /api/requests/:id/accept
// Signed-in donors, admins, and volunteers can accept one pending request.
// Atomic update guarantees only one donor can be assigned to a request.
export const acceptRequest = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request id" });
    }

    const user = req.user;
    const role = getUserRole(user);

    if (!ALLOWED_DONOR_ROLES.includes(role)) {
      return res.status(403).json({
        message: "Only donors, volunteers, and admins can accept requests",
      });
    }

    const rawPhone = req.body?.donorPhone;
    const donorPhone = typeof rawPhone === "string" ? rawPhone.trim() : "";
    const digitsOnly = donorPhone.replace(/\D/g, "");

    if (!donorPhone) {
      return res
        .status(400)
        .json({ message: "Donor phone number is required" });
    }

    if (
      donorPhone.length < 6 ||
      donorPhone.length > 20 ||
      !/^[0-9+\-\s()]+$/.test(donorPhone) ||
      digitsOnly.length < 6
    ) {
      return res
        .status(400)
        .json({ message: "Please enter a valid donor phone number" });
    }

    const collection = db.collection("donationRequests");
    const requestId = new ObjectId(id);
    const now = new Date();

    const donorInfo = {
      donorId: String(user._id),
      donorName: user.name || "",
      donorEmail: user.email || "",
      donorPhone,
    };

    // Only update while the request is still pending and has no donor yet.
    const result = await collection.updateOne(
      {
        _id: requestId,
        status: "pending",
        $or: [{ donorInfo: { $exists: false } }, { donorInfo: null }],
      },
      {
        $set: {
          status: "in-progress",
          donorInfo,
          acceptedAt: now,
          updatedAt: now,
        },
      }
    );

    if (result.modifiedCount === 1) {
      const updatedRequest = await collection.findOne({ _id: requestId });

      return res.status(200).json({
        message: "Donation request accepted successfully",
        request: serializeRequest(updatedRequest),
      });
    }

    const existingRequest = await collection.findOne({ _id: requestId });

    if (!existingRequest) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    if (existingRequest.status !== "pending" || existingRequest.donorInfo) {
      return res.status(409).json({
        message:
          "This donation request has already been accepted or is no longer pending",
      });
    }

    return res.status(409).json({
      message: "Could not accept this donation request. Please try again.",
    });
  } catch (error) {
    console.error("Accept donation request error:", error);
    return res
      .status(500)
      .json({ message: "Failed to accept donation request" });
  }
};

// POST /api/requests
// Saves a new donation request into the "donationRequests" collection.
// Requester identity always comes from the JWT-verified database user.
export const createRequest = async (req, res) => {
  try {
    const user = req.user;
    const body = req.body || {};

    if (!user) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const requestData = {
      recipientName: clean(body.recipientName),
      mobileNumber: clean(body.mobileNumber),
      recipientDistrict: clean(body.recipientDistrict),
      recipientUpazila: clean(body.recipientUpazila),
      hospitalName: clean(body.hospitalName),
      fullAddress: clean(body.fullAddress),
      bloodGroup: clean(body.bloodGroup),
      donationDate: clean(body.donationDate),
      donationTime: clean(body.donationTime),
      requestMessage: clean(body.requestMessage),
    };

    // Required fields check (server-side)
    const missingField = REQUEST_REQUIRED_FIELDS.find(
      (field) => !requestData[field]
    );
    if (missingField) {
      return res
        .status(400)
        .json({ message: `Missing required field: ${missingField}` });
    }

    if (!BLOOD_GROUPS.includes(requestData.bloodGroup)) {
      return res.status(400).json({ message: "Invalid blood group" });
    }

    // Ignore requesterId/requesterName/requesterEmail from the request body.
    const requesterId = String(user._id);
    const requesterName = clean(user.name);
    const requesterEmail = clean(user.email);

    if (!requesterName || !requesterEmail) {
      return res
        .status(400)
        .json({ message: "Requester name and email are required" });
    }

    const newRequest = {
      ...requestData,
      requesterId,
      requesterName,
      requesterEmail,
      status: "pending",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const collection = db.collection("donationRequests");
    const result = await collection.insertOne(newRequest);

    return res.status(201).json({
      message: "Donation request created successfully",
      request: { ...newRequest, _id: result.insertedId.toString() },
    });
  } catch (error) {
    console.error("Create donation request error:", error);
    return res
      .status(500)
      .json({ message: "Failed to create donation request" });
  }
};
