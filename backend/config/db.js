const dns = require('dns');
const mongoose = require('mongoose');

let memoryServer = null;

/**
 * Connect to MongoDB using MONGO_URI, with optional local dev fallback if Atlas/local mongod is unavailable.
 */
async function connectDB() {
  const mongoUri =
    process.env.MONGO_URI ||
    process.env.MONGODB_URI ||
    'mongodb://127.0.0.1:27017/projectmanager';

  if (mongoUri.startsWith('mongodb+srv://')) {
    const currentServers = dns.getServers();
    const onlyLoopback =
      currentServers.length === 0 ||
      currentServers.every((s) => s === '127.0.0.1' || s === '::1');
    if (onlyLoopback) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
  }

  try {
    const conn = await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
    console.log(`MongoDB connected: ${conn.connection.host}`);
    return conn;
  } catch (err) {
    // Fallback to local mongodb-memory-server in development if installed
    let MongoMemoryServer;
    try {
      ({ MongoMemoryServer } = require('mongodb-memory-server'));
    } catch {
      throw err;
    }

    console.warn(`Primary MongoDB unavailable (${err.message}). Starting local in-memory MongoDB...`);
    memoryServer = await MongoMemoryServer.create();
    const memUri = memoryServer.getUri('projectmanager');
    const conn = await mongoose.connect(memUri);
    console.log(`Local MongoDB memory server connected: ${conn.connection.host}`);
    return conn;
  }
}

module.exports = connectDB;
