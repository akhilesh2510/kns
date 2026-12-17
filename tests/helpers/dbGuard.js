import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../../models/db.js';

let memoryServer = null;

/**
 * Extracts the database name from a MongoDB connection URI.
 */
export function extractDbNameFromUri(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const match = uri.match(/mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/i);
  return match ? decodeURIComponent(match[1]).trim() : '';
}

/**
 * Safety guard: strictly rejects any URI targeting the production database (KNSPL).
 */
export function assertSafeTestUri(uri) {
  const dbName = extractDbNameFromUri(uri);
  if (!dbName || dbName.toUpperCase() === 'KNSPL') {
    throw new Error(
      `[TEST SAFETY ABORT] Refusing to run tests against production database "${dbName || 'unknown'}". ` +
      `Tests must use MongoMemoryServer or a dedicated test database (e.g. KNSPL_TESTING).`
    );
  }
}

/**
 * Starts an isolated MongoDB instance (MongoMemoryServer by default, or MONGODB_TEST_URI if set)
 * and sets process.env.MONGODB_URI for the duration of the test run.
 */
export async function startIsolatedTestDb() {
  const explicitTestUri = (process.env.MONGODB_TEST_URI || '').trim();
  let targetUri = '';

  if (explicitTestUri) {
    assertSafeTestUri(explicitTestUri);
    targetUri = explicitTestUri;
  } else {
    memoryServer = await MongoMemoryServer.create({
      instance: { dbName: 'KNSPL_TESTING' },
    });
    targetUri = memoryServer.getUri('KNSPL_TESTING');
  }

  assertSafeTestUri(targetUri);
  process.env.MONGODB_URI = targetUri;
  process.env.MONGO_URI = targetUri;
  process.env.NODE_ENV = 'test';

  await connectDB(targetUri);

  if (mongoose.connection.name === 'KNSPL') {
    await disconnectDB();
    throw new Error('[TEST SAFETY ABORT] Connected database resolved to KNSPL!');
  }

  return targetUri;
}

/**
 * Clears all collections in the isolated test database between tests.
 */
export async function clearTestDb() {
  if (mongoose.connection.readyState !== 1) return;
  if (mongoose.connection.name === 'KNSPL') {
    throw new Error('[TEST SAFETY ABORT] Refusing to clear collections on KNSPL!');
  }
  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

/**
 * Disconnects Mongoose and stops MongoMemoryServer if started.
 */
export async function stopIsolatedTestDb() {
  await disconnectDB();
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
