const dns = require('dns');
const mongoose = require('mongoose');

/**
 * Connect to MongoDB using MONGO_URI from environment variables.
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

  const conn = await mongoose.connect(mongoUri);
  console.log(`MongoDB connected: ${conn.connection.host}`);
  return conn;
}

module.exports = connectDB;
