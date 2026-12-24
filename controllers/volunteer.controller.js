import { getDonationRequestStats } from "../services/dashboard.service.js";

export const getVolunteerDashboardStats = async (req, res) => {
  try {
    const stats = await getDonationRequestStats();

    return res.status(200).json(stats);
  } catch (error) {
    console.error("Get volunteer dashboard stats error:", error);
    return res
      .status(500)
      .json({ message: "Failed to fetch volunteer dashboard statistics" });
  }
};
