import { MongoClient } from "mongodb";
import "dotenv/config";

// Reuse the same environment variable and database name as index.js / the frontend auth config
const client = new MongoClient(process.env.MONGODB_URI);
const db = client.db("bloodbridge");

export { client, db };
export default db;
