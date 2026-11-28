import mongoose from 'mongoose';
import { logger } from '../server/logger.js';

/**
 * Global connection cache for serverless environments (Netlify Functions)
 * and local Node.js / Vite development.
 */
let cached = globalThis.mongoose;

if (!cached) {
  cached = globalThis.mongoose = { conn: null, promise: null, listenersAttached: false };
}

function attachConnectionListeners() {
  if (cached.listenersAttached) return;
  cached.listenersAttached = true;

  mongoose.connection.on('connected', () => {
    logger.info('mongodb', 'connection_established', 'MongoDB connection established', {
      metadata: { dbName: mongoose.connection.name || 'KNSPL' },
    });
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('mongodb', 'connection_lost', 'MongoDB connection disconnected');
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('mongodb', 'connection_reconnected', 'MongoDB connection re-established');
  });

  mongoose.connection.on('error', (err) => {
    logger.error('mongodb', 'connection_error', err?.message || 'MongoDB connection error', {
      error: err,
    });
  });
}

/**
 * Returns the active MongoDB URI from runtime environment variables.
 * Never reads from filesystem or hardcoded values.
 */
export function getMongoUri() {
  return (process.env.MONGODB_URI || process.env.MONGO_URI || '').trim();
}

/**
 * Backwards-compatible export for modules importing MONGODB_URI.
 * Evaluates dynamically to avoid static bundling of secrets.
 */
export const MONGODB_URI = '';

/**
 * Connect to MongoDB database securely using runtime environment variables.
 *
 * @param {string} [customUri] Optional connection URI override
 * @returns {Promise<typeof mongoose>}
 */
export async function connectDB(customUri) {
  const uri = (customUri || getMongoUri()).trim();

  if (!uri || uri === 'INSERT_YOUR_MONGODB_LINK_HERE') {
    const errorMsg = 'MONGODB_URI is not configured. Please configure the MONGODB_URI environment variable.';
    console.error(`⚠️ [MongoDB] ${errorMsg}`);
    throw new Error(errorMsg);
  }

  // Reuse existing live connection (readyState 1 = connected)
  if (cached.conn && mongoose.connection.readyState === 1) {
    return cached.conn;
  }

  // If currently connecting (readyState 2 = connecting) and promise exists, await it
  if (cached.promise && mongoose.connection.readyState === 2) {
    try {
      cached.conn = await cached.promise;
      return cached.conn;
    } catch {
      cached.promise = null;
      cached.conn = null;
    }
  }

  const opts = {
    bufferCommands: false,
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  };

  attachConnectionListeners();
  logger.info('mongodb', 'connection_initiated', 'Initiating MongoDB connection');
  cached.promise = mongoose.connect(uri, opts).then((m) => {
    cached.conn = m;
    return m;
  });

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    cached.conn = null;
    logger.error('mongodb', 'connection_failed', `MongoDB connection failed: ${e.message}`, {
      error: e,
    });
    throw e;
  }

  return cached.conn;
}

/**
 * Disconnect from MongoDB
 */
export async function disconnectDB() {
  if (cached.conn) {
    await mongoose.disconnect();
    cached.conn = null;
    cached.promise = null;
    console.log('🔌 [MongoDB] Disconnected from database.');
  }
}

export default connectDB;
