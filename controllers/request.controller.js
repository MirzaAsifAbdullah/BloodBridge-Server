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

// GET /api/requests?page=1&limit=9
// Public endpoint: returns paginated pending donation requests (no login required).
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
    const projection = { requesterId: 0, requesterEmail: 0 };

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
// Signed-in users only: returns requests created by the current user.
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

    // Match the logged-in user's ID or email so users only see their own requests.
    const userId = String(user._id);
    const ownerFilters = [{ requesterEmail: user.email }];

    if (ObjectId.isValid(userId)) {
      ownerFilters.push(
        { requesterId: userId },
        { requesterId: new ObjectId(userId) }
      );
    } else {
      ownerFilters.push({ requesterId: userId });
    }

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
// TODO: add role middleware so only admin/volunteer users can access this route.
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
// TODO: add role middleware so only admin/volunteer users can access this route.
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

    if (!isRequestOwner(request, req.user)) {
      return res
        .status(403)
        .json({ message: "You can only update your own donation requests" });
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
// Public endpoint: returns one donation request by its id (no login required).
export const getRequestById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid request id" });
    }

    const request = await db
      .collection("donationRequests")
      .findOne(
        { _id: new ObjectId(id) },
        { projection: { requesterId: 0 } }
      );

    if (!request) {
      return res.status(404).json({ message: "Donation request not found" });
    }

    return res.status(200).json({
      request: serializeRequest(request),
    });
  } catch (error) {
    console.error("Get donation request error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donation request" });
  }
};

// POST /api/requests
// Saves a new donation request into the "donationRequests" collection.
export const createRequest = async (req, res) => {
  try {
    // TODO: When JWT middleware is added, req.user will be set by it.
    // For now there is no auth middleware, so requester details fall back to the body.
    const user = req.user;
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

    // Use the authenticated user when JWT middleware provides it;
    // otherwise temporarily accept requester details from the request body.
    const requesterId = user?._id || clean(body.requesterId);
    const requesterName = user?.name || clean(body.requesterName);
    const requesterEmail = user?.email || clean(body.requesterEmail);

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
