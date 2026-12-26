import { ObjectId } from "mongodb";
import { db } from "../config/db.js";
import {
  BLOOD_GROUPS,
  buildDistrictRegexes,
  buildUpazilaRegexes,
} from "../utils/locations.js";

// Public donor data must never include private contact details such as email
// or phone numbers.
const PUBLIC_DONOR_PROJECTION = {
  name: 1,
  image: 1,
  bloodGroup: 1,
  division: 1,
  district: 1,
  upazila: 1,
};

const serializePublicDonor = (donor) => ({
  _id: donor._id.toString(),
  name: donor.name || "",
  image: donor.image || "",
  bloodGroup: donor.bloodGroup || "",
  division: donor.division || "",
  district: donor.district || "",
  upazila: donor.upazila || "",
});

// Used only by the individual donor details modal. It intentionally returns a
// tightly scoped projection so no account or authentication fields leak.
const DONOR_DETAILS_PROJECTION = {
  name: 1,
  email: 1,
  image: 1,
  bloodGroup: 1,
  district: 1,
  upazila: 1,
};

const serializeDonorDetails = (donor) => ({
  _id: donor._id.toString(),
  name: donor.name || "",
  email: donor.email || "",
  image: donor.image || "",
  bloodGroup: donor.bloodGroup || "",
  district: donor.district || "",
  upazila: donor.upazila || "",
});

const getQueryString = (value) =>
  typeof value === "string" ? value.trim() : "";

export const getDonors = async (req, res) => {
  try {
    const bloodGroupParam = getQueryString(req.query.bloodGroup);
    const district = getQueryString(req.query.district);
    const upazila = getQueryString(req.query.upazila);

    const filter = { role: "donor", blocked: { $ne: true } };

    if (bloodGroupParam) {
      const bloodGroup = bloodGroupParam.toUpperCase();
      if (!BLOOD_GROUPS.includes(bloodGroup)) {
        return res.status(400).json({ message: "Invalid blood group" });
      }
      filter.bloodGroup = bloodGroup;
    }

    if (district) {
      filter.district = { $in: buildDistrictRegexes(district) };
    }

    if (upazila) {
      filter.upazila = { $in: buildUpazilaRegexes(upazila, district) };
    }

    const documents = await db
      .collection("user")
      .find(filter, { projection: PUBLIC_DONOR_PROJECTION })
      .sort({ createdAt: -1 })
      .toArray();

    const donors = documents.map(serializePublicDonor);

    return res.status(200).json({ donors, total: donors.length });
  } catch (error) {
    console.error("Get donors error:", error);
    return res.status(500).json({ message: "Failed to fetch donors" });
  }
};

export const getDonorDetailsById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid donor id" });
    }

    const donor = await db.collection("user").findOne(
      { _id: new ObjectId(id), role: "donor", blocked: { $ne: true } },
      { projection: DONOR_DETAILS_PROJECTION }
    );

    if (!donor) {
      return res.status(404).json({ message: "Donor not found" });
    }

    return res.status(200).json({ donor: serializeDonorDetails(donor) });
  } catch (error) {
    console.error("Get donor details error:", error);
    return res.status(500).json({ message: "Failed to fetch donor details" });
  }
};

export const getDonorById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid donor id" });
    }

    const donor = await db.collection("user").findOne(
      { _id: new ObjectId(id), role: "donor", blocked: { $ne: true } },
      { projection: PUBLIC_DONOR_PROJECTION }
    );

    if (!donor) {
      return res.status(404).json({ message: "Donor not found" });
    }

    return res.status(200).json({ donor: serializePublicDonor(donor) });
  } catch (error) {
    console.error("Get donor by id error:", error);
    return res.status(500).json({ message: "Failed to fetch donor" });
  }
};

export const createDonor = (req, res) => {
  res.status(201).json({ message: "Create donor - not implemented yet" });
};
