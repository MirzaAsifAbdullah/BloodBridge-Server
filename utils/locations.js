export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

export const DIVISIONS = [
  "Dhaka",
  "Chattogram",
  "Rajshahi",
  "Khulna",
  "Barishal",
  "Sylhet",
  "Rangpur",
  "Mymensingh",
];

const DIVISION_DISTRICTS = {
  Dhaka: [
    "Dhaka",
    "Dhaka Metropolitan North",
    "Dhaka Metropolitan South",
    "Faridpur",
    "Gazipur",
    "Gopalganj",
    "Kishoreganj",
    "Madaripur",
    "Manikganj",
    "Munshiganj",
    "Narayanganj",
    "Narsingdi",
    "Rajbari",
    "Shariatpur",
    "Tangail",
  ],
  Chattogram: [
    "Chattogram",
    "Bandarban",
    "Brahmanbaria",
    "Chandpur",
    "Cox's Bazar",
    "Cumilla",
    "Feni",
    "Khagrachhari",
    "Lakshmipur",
    "Noakhali",
    "Rangamati",
  ],
  Rajshahi: [
    "Rajshahi",
    "Bogura",
    "Chapainawabganj",
    "Joypurhat",
    "Naogaon",
    "Natore",
    "Pabna",
    "Sirajganj",
  ],
  Khulna: [
    "Khulna",
    "Bagerhat",
    "Chuadanga",
    "Jashore",
    "Jhenaidah",
    "Kushtia",
    "Magura",
    "Meherpur",
    "Narail",
    "Satkhira",
  ],
  Barishal: [
    "Barishal",
    "Barguna",
    "Bhola",
    "Jhalokati",
    "Patuakhali",
    "Pirojpur",
  ],
  Sylhet: ["Sylhet", "Habiganj", "Moulvibazar", "Sunamganj"],
  Rangpur: [
    "Rangpur",
    "Dinajpur",
    "Gaibandha",
    "Kurigram",
    "Lalmonirhat",
    "Nilphamari",
    "Panchagarh",
    "Thakurgaon",
  ],
  Mymensingh: ["Mymensingh", "Jamalpur", "Netrokona", "Sherpur"],
};

const DISTRICT_ALIASES = {
  Barishal: ["Barisal"],
  Bogura: ["Bogra"],
  Chapainawabganj: ["Chapai Nawabganj", "Chapainababganj"],
  Chattogram: ["Chittagong"],
  "Cox's Bazar": ["Coxs Bazar", "Cox’s Bazar"],
  Cumilla: ["Comilla"],
  Jashore: ["Jessore"],
  Jhalokati: ["Jhalokathi"],
  Joypurhat: ["Jaipurhat"],
  Khagrachhari: ["Khagrachari"],
  Moulvibazar: ["Maulvibazar"],
  Netrokona: ["Netrakona"],
};

const normalizeKey = (value) =>
  typeof value === "string" ? value.trim().toLowerCase() : "";

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const createExactRegex = (value) =>
  new RegExp(`^${escapeRegex(value)}$`, "i");

const getCanonicalDistrict = (district) => {
  const key = normalizeKey(district);
  if (!key) return "";

  for (const [division, districts] of Object.entries(DIVISION_DISTRICTS)) {
    for (const canonical of districts) {
      const aliases = DISTRICT_ALIASES[canonical] || [];
      if (
        normalizeKey(canonical) === key ||
        aliases.some((alias) => normalizeKey(alias) === key)
      ) {
        return { canonical, division };
      }
    }
  }

  return null;
};

export const normalizeDivision = (division) => {
  const key = normalizeKey(division);
  if (!key) return "";
  return DIVISIONS.find((item) => normalizeKey(item) === key) || "";
};

export const buildDistrictRegexes = (district) => {
  const raw = typeof district === "string" ? district.trim() : "";
  if (!raw) return [];

  const variants = new Set([raw]);
  const matched = getCanonicalDistrict(raw);

  if (matched) {
    variants.add(matched.canonical);
    for (const alias of DISTRICT_ALIASES[matched.canonical] || []) {
      variants.add(alias);
    }
  }

  return [...variants].map(createExactRegex);
};

export const buildUpazilaRegexes = (upazila, district) => {
  const raw = typeof upazila === "string" ? upazila.trim() : "";
  if (!raw) return [];

  const variants = new Set([raw]);
  const withoutParenthetical = raw.replace(/\s*\([^)]*\)\s*$/, "").trim();

  if (withoutParenthetical) {
    variants.add(withoutParenthetical);
  }

  for (const value of [raw, withoutParenthetical]) {
    if (/\s+sadar$/i.test(value)) {
      variants.add("Sadar");
      const prefix = value.replace(/\s+sadar$/i, "").trim();
      if (prefix) variants.add(prefix);
    }
  }

  const matched = getCanonicalDistrict(district);
  if (matched && /^sadar$/i.test(raw)) {
    variants.add(`${matched.canonical} Sadar`);
  }

  return [...variants].map(createExactRegex);
};

export const buildDivisionDistrictRegexes = (division) => {
  const canonicalDivision = normalizeDivision(division);
  if (!canonicalDivision) return [];

  const variants = new Set();

  for (const district of DIVISION_DISTRICTS[canonicalDivision] || []) {
    variants.add(district);
    for (const alias of DISTRICT_ALIASES[district] || []) {
      variants.add(alias);
    }
  }

  return [...variants].map(createExactRegex);
};
