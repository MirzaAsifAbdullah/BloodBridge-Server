import { db } from "../config/db.js";

export const getDonationRequestStats = async (filter = {}) => {
  const requestsCollection = db.collection("donationRequests");

  const [totalRequests, pendingRequests, completedDonations] =
    await Promise.all([
      requestsCollection.countDocuments(filter),
      requestsCollection.countDocuments({ ...filter, status: "pending" }),
      requestsCollection.countDocuments({ ...filter, status: "done" }),
    ]);

  return {
    totalRequests,
    pendingRequests,
    completedDonations,
  };
};

export const getRecentDonationRequests = async (filter = {}, limit = 3) => {
  const documents = await db
    .collection("donationRequests")
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();

  return documents.map((request) => ({
    ...request,
    _id: request._id.toString(),
  }));
};
