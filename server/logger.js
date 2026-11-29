import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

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
const MAX_QUEUE_SIZE = 1000;
const FLUSH_INTERVAL_MS = 200;
const DEDUP_WINDOW_MS = 2000;

// Log rotation configuration
const DEFAULT_LOG_DIR = path.resolve(process.cwd(), 'logs');
const MAX_LOG_SIZE_BYTES = parseInt(process.env.LOG_MAX_SIZE_BYTES || '', 10) || 10 * 1024 * 1024; // 10MB
const MAX_LOG_FILES = parseInt(process.env.LOG_MAX_FILES || '', 10) || 5;

const SENSITIVE_KEY_PATTERN =
  /(password|passwd|pwd|secret|token|authorization|cookie|set-cookie|api[-_]?key|private[-_]?key|encryption[-_]?key|mongo(db)?[-_]?uri|connection[-_]?string|credential|session[-_]?id|auth[-_]?code)/i;

const SENSITIVE_VALUE_PATTERNS = [
  /mongodb(\+srv)?:\/\/[^\s'"]+/gi,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /(password|secret|token|apiKey|auth_token)=([^&\s'"]+)/gi,
];

export function isProductionEnv() {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.RENDER === 'true' ||
    Boolean(process.env.RENDER_SERVICE_ID)
  );
}

export function getEnvironmentName() {
  return isProductionEnv() ? 'production' : 'development';
}

export function getLogDirectory() {
  const dir = process.env.LOG_DIR ? path.resolve(process.env.LOG_DIR) : DEFAULT_LOG_DIR;
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  } catch (err) {
    // If directory creation fails (e.g. read-only filesystem), fallback gracefully
  }
  return dir;
}

export function getLogFilePath(environment = null) {
  if (process.env.LOG_FILE_PATH) {
    return path.resolve(process.env.LOG_FILE_PATH);
  }
  const env = environment || getEnvironmentName();
  const dir = getLogDirectory();
  return path.join(dir, `${env}.log`);
}

function getMinLogLevelValue() {
  const configured = String(process.env.LOG_LEVEL || '').trim().toUpperCase();
  if (configured && LOG_LEVELS[configured] !== undefined) {
    return LOG_LEVELS[configured];
  }
  return isProductionEnv() ? LOG_LEVELS.INFO : LOG_LEVELS.DEBUG;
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

// Log rotation logic
let isRotating = false;
const currentFileSizes = new Map();

export function rotateLogFileIfNeeded(filePath) {
  if (isRotating) return;
  try {
    let size = currentFileSizes.get(filePath);
    if (size === undefined) {
      if (fs.existsSync(filePath)) {
        size = fs.statSync(filePath).size;
      } else {
        size = 0;
      }
      currentFileSizes.set(filePath, size);
    }

    if (size >= MAX_LOG_SIZE_BYTES) {
      isRotating = true;
      try {
        for (let i = MAX_LOG_FILES - 1; i >= 1; i--) {
          const src = `${filePath}.${i}`;
          const dest = `${filePath}.${i + 1}`;
          if (fs.existsSync(src)) {
            if (i + 1 > MAX_LOG_FILES) {
              fs.unlinkSync(src);
            } else {
              fs.renameSync(src, dest);
            }
          }
        }
        if (fs.existsSync(filePath)) {
          fs.renameSync(filePath, `${filePath}.1`);
        }
        currentFileSizes.set(filePath, 0);
      } finally {
        isRotating = false;
      }
    }
  } catch (err) {
    isRotating = false;
  }
}

// In-memory queue for non-blocking file writes
const fileWriteQueue = [];
const recentDedupMap = new Map();
let fileWriteTimer = null;
let isWritingToFile = false;

function scheduleFileFlush() {
  if (fileWriteTimer) return;
  fileWriteTimer = setTimeout(() => {
    fileWriteTimer = null;
    void processFileQueue();
  }, FLUSH_INTERVAL_MS);
  if (typeof fileWriteTimer.unref === 'function') {
    fileWriteTimer.unref();
  }
}

async function processFileQueue() {
  if (isWritingToFile || fileWriteQueue.length === 0) return;
  isWritingToFile = true;

  const entries = fileWriteQueue.splice(0, 100);
  if (entries.length === 0) {
    isWritingToFile = false;
    return;
  }

  const grouped = new Map();
  for (const entry of entries) {
    const filePath = getLogFilePath(entry.environment);
    if (!grouped.has(filePath)) grouped.set(filePath, []);
    grouped.get(filePath).push(JSON.stringify(entry) + '\n');
  }

  for (const [filePath, lines] of grouped.entries()) {
    try {
      rotateLogFileIfNeeded(filePath);
      const content = lines.join('');
      await fs.promises.appendFile(filePath, content, { encoding: 'utf8', mode: 0o644 });
      const currentSize = currentFileSizes.get(filePath) || 0;
      currentFileSizes.set(filePath, currentSize + Buffer.byteLength(content, 'utf8'));
    } catch (err) {
      // Fallback: output to stderr so log is not lost, never crash
      try {
        process.stderr.write(`[LOG_FILE_WRITE_FAIL] ${lines.join('')}`);
      } catch {}
    }
  }

  isWritingToFile = false;
  if (fileWriteQueue.length > 0) {
    scheduleFileFlush();
  }
}

export async function flushLogs() {
  if (isProductionEnv()) return;
  if (fileWriteTimer) {
    clearTimeout(fileWriteTimer);
    fileWriteTimer = null;
  }
  while (fileWriteQueue.length > 0) {
    await processFileQueue();
  }
}

function enqueueFileWrite(entry) {
  if (isProductionEnv()) return;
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

  if (fileWriteQueue.length >= MAX_QUEUE_SIZE) {
    // Drop oldest DEBUG/INFO first to preserve ERROR/FATAL logs
    const dropIdx = fileWriteQueue.findIndex(
      (item) => item.level === 'DEBUG' || item.level === 'INFO'
    );
    fileWriteQueue.splice(dropIdx >= 0 ? dropIdx : 0, 1);
  }

  fileWriteQueue.push(entry);

  if (fileWriteQueue.length >= 25) {
    void processFileQueue();
  } else {
    scheduleFileFlush();
  }
}

function writeToConsole(entry) {
  const isProd = isProductionEnv();
  const isError = entry.level === 'ERROR' || entry.level === 'FATAL';

  if (isProd) {
    const line = `${JSON.stringify(entry)}\n`;
    if (isError) {
      process.stderr.write(line);
    } else {
      process.stdout.write(line);
    }
    return;
  }

  // Readable development console output
  const ts = entry.timestamp;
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
  service = 'kns-portal-api',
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

  const nowIso = timestamp instanceof Date
    ? timestamp.toISOString()
    : typeof timestamp === 'string'
    ? timestamp
    : new Date().toISOString();

  return {
    timestamp: nowIso,
    environment:
      environment === 'production' || environment === 'development'
        ? environment
        : getEnvironmentName(),
    level: normalizedLevel,
    service: redactString(service || 'kns-portal-api', 60),
    component: component === 'frontend' ? 'frontend' : 'backend',
    module: redactString(module || 'server', 80),
    operation: redactString(operation || 'general', 100),
    eventName: `${redactString(module || 'server', 80)}:${redactString(operation || 'general', 100)}`,
    requestId: requestId ? redactString(requestId, 80) : null,
    message: redactString(message || (errObj ? errObj.message : ''), MAX_MESSAGE_LEN),
    errorName: errorName ? redactString(errorName, 100) : null,
    stackTrace,
    statusCode: typeof statusCode === 'number' ? statusCode : null,
    durationMs: typeof durationMs === 'number' ? Math.round(durationMs) : null,
    httpMethod: httpMethod ? String(httpMethod).toUpperCase().slice(0, 12) : null,
    endpoint: endpoint ? redactString(endpoint, 240) : null,
    metadata: sanitizeMetadata(metadata),
    userRole: userRole ? redactString(userRole, 40) : null,
    userId: userId ? redactString(userId, 80) : null,
  };
}

export function logEvent(params) {
  if (isProductionEnv()) {
    return null;
  }
  try {
    const entry = createLogEntry(params);
    const minLevel = getMinLogLevelValue();
    if (LOG_LEVELS[entry.level] < minLevel) {
      return entry;
    }
    writeToConsole(entry);
    enqueueFileWrite(entry);
    return entry;
  } catch {
    return null;
  }
}

export function persistIngestedFrontendLog(entry) {
  if (isProductionEnv()) {
    return null;
  }
  try {
    const normalized = createLogEntry({
      ...entry,
      component: 'frontend',
    });
    enqueueFileWrite(normalized);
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
  getQueueSize: () => fileWriteQueue.length,
};

export default logger;
