import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { ApplicationLog } from '../models/ApplicationLog.js';

export const LOG_LEVELS = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
  FATAL: 50,
};

const MAX_MESSAGE_LEN = 1200;
const MAX_STACK_LEN = 4000;
const MAX_METADATA_JSON_LEN = 4000;
const MAX_QUEUE_SIZE = 500;
const BATCH_SIZE = 25;
const FLUSH_INTERVAL_MS = 1500;
const DEDUP_WINDOW_MS = 2000;

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|secret|token|authorization|cookie|set-cookie|api[-_]?key|private[-_]?key|encryption[-_]?key|mongo(db)?[-_]?uri|connection[-_]?string|credential|session[-_]?id|auth[-_]?code|rejectionReason)/i;

const SENSITIVE_VALUE_PATTERNS = [
  /mongodb(\+srv)?:\/\/[^\s'"]+/gi,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /(password|secret|token|apiKey|auth_token)=([^&\s'"]+)/gi,
];

function isProductionEnv() {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.RENDER === 'true' ||
    Boolean(process.env.RENDER_SERVICE_ID)
  );
}

export function getEnvironmentName() {
  return isProductionEnv() ? 'production' : 'development';
}

function getMinLogLevelValue() {
  const configured = String(process.env.LOG_LEVEL || '').trim().toUpperCase();
  if (configured && LOG_LEVELS[configured] !== undefined) {
    return LOG_LEVELS[configured];
  }
  return isProductionEnv() ? LOG_LEVELS.INFO : LOG_LEVELS.DEBUG;
}

function shouldPersistToMongo() {
  const flag = String(process.env.PERSIST_LOGS || '').trim().toLowerCase();
  if (flag === 'false' || flag === '0') return false;
  if (flag === 'true' || flag === '1') return true;
  // Production persists by default; development persists only if PERSIST_LOGS=true
  return isProductionEnv();
}

export function redactString(input, maxLen = MAX_MESSAGE_LEN) {
  if (input === null || input === undefined) return '';
  let str = String(input);
  for (const pattern of SENSITIVE_VALUE_PATTERNS) {
    str = str.replace(pattern, (match, p1) => {
      if (match.toLowerCase().startsWith('mongodb')) return 'mongodb://[REDACTED]';
      if (match.toLowerCase().startsWith('bearer')) return 'Bearer [REDACTED]';
      if (p1) return `${p1}=[REDACTED]`;
      return '[REDACTED]';
    });
  }
  if (str.length > maxLen) {
    return `${str.slice(0, maxLen)}... [TRUNCATED]`;
  }
  return str;
}

export function sanitizeValue(val, depth = 0) {
  if (val === null || val === undefined) return val;
  if (depth > 4) return '[MAX_DEPTH]';

  if (typeof val === 'string') {
    return redactString(val, 600);
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (val instanceof Error) {
    return {
      name: val.name,
      message: redactString(val.message, MAX_MESSAGE_LEN),
    };
  }
  if (Array.isArray(val)) {
    return val.slice(0, 25).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof val === 'object') {
    const clean = {};
    const entries = Object.entries(val).slice(0, 40);
    for (const [k, v] of entries) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitizeValue(v, depth + 1);
      }
    }
    return clean;
  }
  return String(val);
}

export function sanitizeMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object') return undefined;
  const cleaned = sanitizeValue(metadata, 0);
  try {
    const serialized = JSON.stringify(cleaned);
    if (serialized.length > MAX_METADATA_JSON_LEN) {
      return {
        _truncated: true,
        preview: serialized.slice(0, MAX_METADATA_JSON_LEN - 50),
      };
    }
  } catch {
    return { _error: 'UNSERIALIZABLE_METADATA' };
  }
  return cleaned;
}

export function validateOrGenerateRequestId(incomingId) {
  if (
    typeof incomingId === 'string' &&
    /^[a-zA-Z0-9._-]{8,64}$/.test(incomingId.trim())
  ) {
    return incomingId.trim();
  }
  return `req_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

export function generateLogId() {
  return `log_${Date.now().toString(36)}_${crypto.randomBytes(5).toString('hex')}`;
}

// In-memory batch queue & deduplication cache
const writeQueue = [];
const recentDedupMap = new Map();
let flushTimer = null;
let isFlushing = false;

function scheduleFlush() {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushLogs();
  }, FLUSH_INTERVAL_MS);
  if (typeof flushTimer.unref === 'function') {
    flushTimer.unref();
  }
}

export async function flushLogs() {
  if (isFlushing || writeQueue.length === 0) return;
  if (mongoose.connection.readyState !== 1) return;

  isFlushing = true;
  const batch = writeQueue.splice(0, BATCH_SIZE);
  try {
    await ApplicationLog.insertMany(batch, { ordered: false });
  } catch (err) {
    // Never crash the app if logging to MongoDB fails
    const msg = redactString(err?.message || 'Unknown MongoDB log write failure', 300);
    process.stderr.write(
      `${JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'WARN',
        component: 'backend',
        module: 'logger',
        operation: 'flushLogs',
        message: `Failed to persist log batch to MongoDB: ${msg}`,
      })}\n`
    );
  } finally {
    isFlushing = false;
    if (writeQueue.length > 0) {
      scheduleFlush();
    }
  }
}

function enqueueForPersistence(entry) {
  if (!shouldPersistToMongo()) return;

  // Deduplicate rapid identical logs in a short window
  const dedupKey = `${entry.component}:${entry.level}:${entry.module}:${entry.operation}:${entry.message}:${entry.requestId || ''}`;
  const now = Date.now();
  const lastSeen = recentDedupMap.get(dedupKey);
  if (lastSeen && now - lastSeen < DEDUP_WINDOW_MS) {
    return;
  }
  recentDedupMap.set(dedupKey, now);
  if (recentDedupMap.size > 500) {
    const cutoff = now - DEDUP_WINDOW_MS;
    for (const [k, ts] of recentDedupMap.entries()) {
      if (ts < cutoff) recentDedupMap.delete(k);
    }
  }

  if (writeQueue.length >= MAX_QUEUE_SIZE) {
    // Drop oldest DEBUG/INFO first to preserve ERROR/FATAL logs
    const dropIdx = writeQueue.findIndex(
      (item) => item.level === 'DEBUG' || item.level === 'INFO'
    );
    writeQueue.splice(dropIdx >= 0 ? dropIdx : 0, 1);
  }

  writeQueue.push(entry);

  if (writeQueue.length >= BATCH_SIZE) {
    void flushLogs();
  } else {
    scheduleFlush();
  }
}

function writeToConsole(entry) {
  const isProd = isProductionEnv();
  const isError = entry.level === 'ERROR' || entry.level === 'FATAL';

  if (isProd) {
    const line = `${JSON.stringify({
      ...entry,
      timestamp: entry.timestamp instanceof Date ? entry.timestamp.toISOString() : entry.timestamp,
    })}\n`;
    if (isError) {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
    return;
  }

  // Readable development console output
  const ts =
    entry.timestamp instanceof Date
      ? entry.timestamp.toISOString()
      : String(entry.timestamp);
  const reqTag = entry.requestId ? ` [${entry.requestId}]` : '';
  const statusTag = entry.statusCode ? ` (${entry.statusCode})` : '';
  const durTag = typeof entry.durationMs === 'number' ? ` ${entry.durationMs}ms` : '';
  const line = `[${ts}] [${entry.level}] [${entry.module}:${entry.operation}]${reqTag} ${entry.message}${statusTag}${durTag}`;

  if (isError) {
    console.error(line);
    if (entry.stackTrace) console.error(entry.stackTrace);
  } else if (entry.level === 'WARN') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export function createLogEntry({
  level = 'INFO',
  component = 'backend',
  module = 'server',
  operation = 'general',
  message = '',
  requestId = null,
  httpMethod = null,
  endpoint = null,
  statusCode = null,
  durationMs = null,
  error = null,
  metadata = undefined,
  userRole = null,
  userId = null,
  environment = null,
  timestamp = null,
} = {}) {
  const normalizedLevel = LOG_LEVELS[String(level).toUpperCase()]
    ? String(level).toUpperCase()
    : 'INFO';

  const errObj = error instanceof Error ? error : null;
  const errorName = errObj ? errObj.name : error?.name || null;
  const stackTrace = errObj?.stack
    ? redactString(errObj.stack, MAX_STACK_LEN)
    : error?.stackTrace
    ? redactString(error.stackTrace, MAX_STACK_LEN)
    : null;

  return {
    logId: generateLogId(),
    timestamp: timestamp ? new Date(timestamp) : new Date(),
    environment:
      environment === 'production' || environment === 'development'
        ? environment
        : getEnvironmentName(),
    component: component === 'frontend' ? 'frontend' : 'backend',
    level: normalizedLevel,
    module: redactString(module || 'server', 80),
    operation: redactString(operation || 'general', 100),
    message: redactString(message || (errObj ? errObj.message : ''), MAX_MESSAGE_LEN),
    requestId: requestId ? redactString(requestId, 80) : null,
    httpMethod: httpMethod ? String(httpMethod).toUpperCase().slice(0, 12) : null,
    endpoint: endpoint ? redactString(endpoint, 240) : null,
    statusCode: typeof statusCode === 'number' ? statusCode : null,
    durationMs: typeof durationMs === 'number' ? Math.round(durationMs) : null,
    errorName: errorName ? redactString(errorName, 100) : null,
    stackTrace,
    metadata: sanitizeMetadata(metadata),
    userRole: userRole ? redactString(userRole, 40) : null,
    userId: userId ? redactString(userId, 80) : null,
  };
}

export function logEvent(params) {
  try {
    const entry = createLogEntry(params);
    const minLevel = getMinLogLevelValue();
    if (LOG_LEVELS[entry.level] < minLevel) {
      return entry;
    }
    writeToConsole(entry);
    enqueueForPersistence(entry);
    return entry;
  } catch {
    return null;
  }
}

export function persistIngestedFrontendLog(entry) {
  try {
    const normalized = createLogEntry({
      ...entry,
      component: 'frontend',
    });
    enqueueForPersistence(normalized);
    return normalized;
  } catch {
    return null;
  }
}

export const logger = {
  debug: (module, operation, message, opts = {}) =>
    logEvent({ ...opts, level: 'DEBUG', module, operation, message }),
  info: (module, operation, message, opts = {}) =>
    logEvent({ ...opts, level: 'INFO', module, operation, message }),
  warn: (module, operation, message, opts = {}) =>
    logEvent({ ...opts, level: 'WARN', module, operation, message }),
  error: (module, operation, message, opts = {}) =>
    logEvent({ ...opts, level: 'ERROR', module, operation, message }),
  fatal: (module, operation, message, opts = {}) =>
    logEvent({ ...opts, level: 'FATAL', module, operation, message }),
  flush: flushLogs,
  getQueueSize: () => writeQueue.length,
};

export default logger;
