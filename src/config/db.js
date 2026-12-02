const mongoose = require('mongoose');

/**
 * Establishes and manages the connection to MongoDB using Mongoose.
 * Features auto-reconnect, robust event logging, and connection pooling.
 */
const connectDB = async () => {
  const mongoUri = process.env.MONGO_URI;

  if (!mongoUri) {
    console.error('FATAL ERROR: MONGO_URI environment variable is not defined.');
    process.exit(1);
  }

  const options = {
    // Maintain up to 10 socket connections for high concurrency
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
    family: 4 // Use IPv4 to avoid IPv6 localhost resolution delays
  };

  try {
    const conn = await mongoose.connect(mongoUri, options);
    console.log(`[Database] MongoDB Connected Successfully: ${conn.connection.host}/${conn.connection.name}`);
  } catch (error) {
    console.error(`[Database] Initial Connection Error: ${error.message}`);
    // Exit process with failure; Docker/PM2 or orchestration should restart container
    process.exit(1);
  }

  // Connection Lifecycle Event Listeners
  mongoose.connection.on('connected', () => {
    console.log('[Database] Mongoose default connection open to DB');
  });

  mongoose.connection.on('error', (err) => {
    console.error(`[Database] Mongoose connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[Database] Mongoose connection disconnected. Attempting reconnection...');
  });
};

module.exports = connectDB;
