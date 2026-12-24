import { db } from "../config/db.js";
import { getDonationRequestStats } from "../services/dashboard.service.js";

export const getAdminDashboardStats = async (req, res) => {
  try {
    const donationsCollection = db.collection("donations");
    const usersCollection = db.collection("user");

    const [donationResult, totalUsers, totalVolunteers, requestStats] =
      await Promise.all([
        donationsCollection
          .aggregate([
            { $match: { paymentStatus: "success" } },
            {
              $group: {
                _id: null,
                total: { $sum: "$amount" },
              },
            },
          ])
          .toArray(),
        usersCollection.countDocuments({}),
        usersCollection.countDocuments({ role: "volunteer" }),
        getDonationRequestStats(),
      ]);

    const rawTotal = donationResult[0]?.total ?? 0;
    const totalDonationsReceived =
      typeof rawTotal === "number" && Number.isFinite(rawTotal)
        ? Math.round(rawTotal * 100) / 100
        : 0;

    return res.status(200).json({
      totalDonationsReceived,
      totalUsers,
      totalVolunteers,
      ...requestStats,
    });
  } catch (error) {
    console.error("Get admin dashboard stats error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch admin dashboard statistics" });
  }
};
