import { MongoClient } from "mongodb";
import "dotenv/config";

const client = new MongoClient(process.env.MONGODB_URI);
const db = client.db("bloodbridge");

export { client, db };
export default db;
