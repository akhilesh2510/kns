import mongoose from 'mongoose';

/**
 * Global connection cache for serverless environments (Netlify Functions)
 * and local Node.js / Vite development.
 */
let cached = globalThis.mongoose;

if (!cached) {
  cached = globalThis.mongoose = { conn: null, promise: null };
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

  console.log('🔄 [MongoDB] Connecting to database...');
  cached.promise = mongoose.connect(uri, opts).then((m) => {
    cached.conn = m;
    console.log(`✅ [MongoDB] Connected successfully to: ${m.connection.name || 'database'}`);
    return m;
  });

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    cached.conn = null;
    console.error('❌ [MongoDB] Connection error:', e.message);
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
