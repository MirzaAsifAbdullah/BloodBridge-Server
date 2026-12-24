import { db } from "../config/db.js";

export const getDonationRequestStats = async () => {
  const requestsCollection = db.collection("donationRequests");

  const [totalRequests, pendingRequests, completedDonations] =
    await Promise.all([
      requestsCollection.countDocuments({}),
      requestsCollection.countDocuments({ status: "pending" }),
      requestsCollection.countDocuments({ status: "done" }),
    ]);

  return {
    totalRequests,
    pendingRequests,
    completedDonations,
  };
};
