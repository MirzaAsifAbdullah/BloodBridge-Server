import { ObjectId } from "mongodb";
import { db } from "../config/db.js";

const DONOR_PROJECTION = {
  name: 1,
  email: 1,
  image: 1,
  bloodGroup: 1,
  division: 1,
  district: 1,
  upazila: 1,
  phone: 1,
  phoneNumber: 1,
  mobileNumber: 1,
  createdAt: 1,
};

// Convert a donor user document to the public shape the frontend expects.
const serializeDonor = (donor) => ({
  _id: donor._id.toString(),
  name: donor.name || "",
  email: donor.email || "",
  image: donor.image || "",
  bloodGroup: donor.bloodGroup || "",
  division: donor.division || "",
  district: donor.district || "",
  upazila: donor.upazila || "",
  phone: donor.phone || donor.phoneNumber || donor.mobileNumber || "",
});

// GET /api/donors
// Public endpoint: returns all active (non-blocked) donor accounts.
export const getDonors = async (req, res) => {
  try {
    const documents = await db
      .collection("user")
      .find(
        { role: "donor", blocked: { $ne: true } },
        { projection: DONOR_PROJECTION }
      )
      .sort({ createdAt: -1 })
      .toArray();

    const donors = documents.map(serializeDonor);

    return res.status(200).json({ donors, total: donors.length });
  } catch (error) {
    console.error("Get donors error:", error);
    return res.status(500).json({ message: "Failed to fetch donors" });
  }
};

// GET /api/donors/:id
// Public endpoint: returns one active donor for the Find Donor detail page.
export const getDonorById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid donor id" });
    }

    const donor = await db.collection("user").findOne(
      { _id: new ObjectId(id), role: "donor", blocked: { $ne: true } },
      { projection: DONOR_PROJECTION }
    );

    if (!donor) {
      return res.status(404).json({ message: "Donor not found" });
    }

    return res.status(200).json({ donor: serializeDonor(donor) });
  } catch (error) {
    console.error("Get donor by id error:", error);
    return res.status(500).json({ message: "Failed to fetch donor" });
  }
};

export const createDonor = (req, res) => {
  // TODO: create a donor in MongoDB
  res.status(201).json({ message: "Create donor - not implemented yet" });
};
