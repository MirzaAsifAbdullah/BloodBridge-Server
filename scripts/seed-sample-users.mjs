import "dotenv/config";
import { MongoClient } from "mongodb";

const SAMPLE_USERS = [
  { name: "Rahim Uddin", bloodGroup: "A+", district: "Dhaka", upazila: "Savar" },
  { name: "Karim Hossain", bloodGroup: "A+", district: "Gazipur", upazila: "Gazipur Sadar" },
  { name: "Nusrat Jahan", bloodGroup: "A+", district: "Chattogram", upazila: "Hathazari" },
  { name: "Tanvir Ahmed", bloodGroup: "A+", district: "Rajshahi", upazila: "Paba" },
  { name: "Sadia Islam", bloodGroup: "A+", district: "Khulna", upazila: "Dumuria" },
  { name: "Mehedi Hasan", bloodGroup: "A-", district: "Dhaka", upazila: "Keraniganj" },
  { name: "Farhana Akter", bloodGroup: "A-", district: "Sylhet", upazila: "Sylhet Sadar" },
  { name: "Sabbir Rahman", bloodGroup: "A-", district: "Bogura", upazila: "Bogura Sadar" },
  { name: "Jannatul Ferdous", bloodGroup: "A-", district: "Barishal", upazila: "Barishal Sadar (Kotwali)" },
  { name: "Arif Chowdhury", bloodGroup: "A-", district: "Mymensingh", upazila: "Mymensingh Sadar" },
  { name: "Sumaiya Khatun", bloodGroup: "B+", district: "Dhaka", upazila: "Dhamrai" },
  { name: "Rakibul Islam", bloodGroup: "B+", district: "Cumilla", upazila: "Daudkandi" },
  { name: "Mim Akter", bloodGroup: "B+", district: "Narayanganj", upazila: "Rupganj" },
  { name: "Shahin Alam", bloodGroup: "B+", district: "Rangpur", upazila: "Rangpur Sadar" },
  { name: "Tasnim Sultana", bloodGroup: "B+", district: "Jashore", upazila: "Jashore Sadar" },
  { name: "Jubayer Hossain", bloodGroup: "B-", district: "Dhaka", upazila: "Nawabganj" },
  { name: "Ruma Begum", bloodGroup: "B-", district: "Khulna", upazila: "Rupsa" },
  { name: "Imran Mahmud", bloodGroup: "B-", district: "Chattogram", upazila: "Sitakunda" },
  { name: "Sharmin Akter", bloodGroup: "B-", district: "Dinajpur", upazila: "Dinajpur Sadar" },
  { name: "Nayeem Islam", bloodGroup: "B-", district: "Patuakhali", upazila: "Patuakhali Sadar" },
  { name: "Anika Tabassum", bloodGroup: "AB+", district: "Tangail", upazila: "Tangail Sadar" },
  { name: "Fahim Shahriar", bloodGroup: "AB+", district: "Kishoreganj", upazila: "Kishoreganj Sadar" },
  { name: "Mahiya Rahman", bloodGroup: "AB+", district: "Cox's Bazar", upazila: "Coxs Bazar Sadar" },
  { name: "Sajid Hossain", bloodGroup: "AB+", district: "Natore", upazila: "Natore Sadar" },
  { name: "Rifat Ara", bloodGroup: "AB+", district: "Faridpur", upazila: "Faridpur Sadar" },
  { name: "Nazmul Islam", bloodGroup: "AB-", district: "Sylhet", upazila: "Beanibazar" },
  { name: "Tahmina Akter", bloodGroup: "AB-", district: "Rajshahi", upazila: "Puthia" },
  { name: "Ashiqur Rahman", bloodGroup: "AB-", district: "Sirajganj", upazila: "Sirajganj Sadar" },
  { name: "Lamia Sultana", bloodGroup: "AB-", district: "Bhola", upazila: "Bhola Sadar" },
  { name: "Rezaul Karim", bloodGroup: "AB-", district: "Moulvibazar", upazila: "Sreemangal" },
  { name: "Faria Islam", bloodGroup: "O+", district: "Dhaka", upazila: "Dohar" },
  { name: "Mahmudul Hasan", bloodGroup: "O+", district: "Gazipur", upazila: "Kaliakair" },
  { name: "Sanjida Akter", bloodGroup: "O+", district: "Chattogram", upazila: "Patiya" },
  { name: "Touhidul Islam", bloodGroup: "O+", district: "Kushtia", upazila: "Kushtia Sadar" },
  { name: "Ayesha Siddika", bloodGroup: "O+", district: "Sunamganj", upazila: "Sunamganj Sadar" },
  { name: "Sohag Mia", bloodGroup: "O-", district: "Satkhira", upazila: "Satkhira Sadar" },
  { name: "Nabila Islam", bloodGroup: "O-", district: "Noakhali", upazila: "Noakhali Sadar" },
  { name: "Rafiqul Islam", bloodGroup: "O-", district: "Rangamati", upazila: "Rangamati Sadar" },
  { name: "Shilpi Akter", bloodGroup: "O-", district: "Gaibandha", upazila: "Gaibandha Sadar" },
  { name: "Mizanur Rahman", bloodGroup: "O-", district: "Sherpur", upazila: "Sherpur Sadar" },
];

const buildSampleDocument = (user, index, now) => {
  const email = `donor${index + 1}@gmail.com`;
  const createdAt = new Date(now.getTime() - index * 60 * 60 * 1000);

  return {
    name: user.name,
    email,
    emailVerified: false,
    image: `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(
      `${user.name}-${index + 1}`
    )}&backgroundColor=dc2626&textColor=ffffff`,
    createdAt,
    updatedAt: createdAt,
    role: "donor",
    bloodGroup: user.bloodGroup,
    district: user.district,
    upazila: user.upazila,
    blocked: false,
  };
};

const client = new MongoClient(process.env.MONGODB_URI);

try {
  await client.connect();
  const db = client.db("bloodbridge");
  const users = db.collection("user");
  const now = new Date();

  const operations = SAMPLE_USERS.map((user, index) => {
    const doc = buildSampleDocument(user, index, now);

    return {
      updateOne: {
        filter: { email: doc.email },
        update: { $setOnInsert: doc },
        upsert: true,
      },
    };
  });

  const result = await users.bulkWrite(operations, { ordered: false });
  const inserted = result.upsertedCount;
  const existing = SAMPLE_USERS.length - inserted;

  console.log(`Sample users requested: ${SAMPLE_USERS.length}`);
  console.log(`Inserted: ${inserted}`);
  console.log(`Already existed (skipped): ${existing}`);
  console.log(`Total sample emails checked: donor1@gmail.com - donor${SAMPLE_USERS.length}@gmail.com`);
} catch (error) {
  console.error("Failed to seed sample users:", error);
  process.exitCode = 1;
} finally {
  await client.close();
}
