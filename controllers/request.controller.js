import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

// GET /api/requests
// Public endpoint: returns only pending donation requests (no login required).
export const getRequests = async (req, res) => {
  try {
    const pendingRequests = await db
      .collection("donationRequests")
      .find(
        { status: "pending" },
        { projection: { requesterId: 0, requesterEmail: 0 } }
      )
      .sort({ createdAt: -1 })
      .toArray();

    // Convert MongoDB _id to a plain string for the frontend
    const requests = pendingRequests.map((request) => ({
      ...request,
      _id: request._id.toString(),
    }));

    return res.status(200).json({ requests });
  } catch (error) {
    console.error("Get donation requests error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donation requests" });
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
      request: { ...request, _id: request._id.toString() },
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
    const clean = (value) =>
      typeof value === "string" ? value.trim() : value ?? "";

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
    const requiredFields = [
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

    const missingField = requiredFields.find((field) => !requestData[field]);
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
