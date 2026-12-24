import express from 'express'
import { MongoClient } from 'mongodb';

import dotenv from 'dotenv';
import apiRoutes from './routes/index.js';

dotenv.config();
const app = express()
const port = 5000



const client = new MongoClient(process.env.MONGODB_URI);

export async function connectToMongoDB() {
  try {
    await client.connect();
    console.log("You successfully connected to MongoDB!");
    return client;
  } catch (err) {
    console.dir(err);
  }
}

connectToMongoDB();

// Parse JSON request bodies
app.use(express.json());

// Allow the Next.js frontend to call this API with cookies
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:3000';
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', frontendUrl);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// API routes (all defined in routes/index.js)
app.use('/api', apiRoutes);




app.get('/', (req, res) => {
  res.send('Hello World!')
})

app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})