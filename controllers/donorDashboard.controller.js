import {
  getDonationRequestStats,
  getRecentDonationRequests,
} from "../services/dashboard.service.js";

const RECENT_REQUESTS_LIMIT = 3;

export const getDonorDashboard = async (req, res) => {
  try {
    const donorId = String(req.user?._id || "");

    if (!donorId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    const ownerFilters = [{ requesterId: donorId }];

    if (req.user.email) {
      ownerFilters.push({ requesterEmail: req.user.email });
    }

    const filter = { $or: ownerFilters };

    const [stats, requests] = await Promise.all([
      getDonationRequestStats(filter),
      getRecentDonationRequests(filter, RECENT_REQUESTS_LIMIT),
    ]);

    return res.status(200).json({
      ...stats,
      requests,
    });
  } catch (error) {
    console.error("Get donor dashboard error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch donor dashboard data" });
  }
};
