import { isProduction } from './environment.js';

const AUTH_TOKEN_KEY = 'inventory_app_auth_token_v1';
const API_BASE_KEY = 'inventory_app_api_base_url';

const LEVELS = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
  FATAL: 50,
};

const SENSITIVE_KEY_RE =
  /(password|passwd|pwd|secret|token|authorization|cookie|api[-_]?key|mongo(db)?[-_]?uri|credential|session)/i;

const SENSITIVE_VALUE_RES = [
  /mongodb(\+srv)?:\/\/[^\s'"]+/gi,
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
];

export function getFrontendEnvironment() {
  return isProduction() ? 'production' : 'development';
}

export function generateRequestId() {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `req_${ts}_${rand}`;
}

function redactStr(input, maxLen = 900) {
  if (input === null || input === undefined) return '';
  let str = String(input);
  for (const re of SENSITIVE_VALUE_RES) {
    str = str.replace(re, (m) =>
      m.toLowerCase().startsWith('mongodb') ? 'mongodb://[REDACTED]' : 'Bearer [REDACTED]'
    );
  }
  return str.length > maxLen ? `${str.slice(0, maxLen)}... [TRUNCATED]` : str;
}

function sanitizeObj(val, depth = 0) {
  if (val === null || val === undefined) return val;
  if (depth > 3) return '[MAX_DEPTH]';
  if (typeof val === 'string') return redactStr(val, 500);
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  if (Array.isArray(val)) return val.slice(0, 15).map((v) => sanitizeObj(v, depth + 1));
  if (typeof val === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(val).slice(0, 25)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED]' : sanitizeObj(v, depth + 1);
    }
    return out;
  }
  return String(val);
}

function resolveIngestUrl() {
  let base = '';
  if (typeof window !== 'undefined') {
    if (window.__API_BASE_URL__) base = String(window.__API_BASE_URL__).trim().replace(/\/+$/, '');
    else {
      try {
        const stored = localStorage.getItem(API_BASE_KEY);
        if (stored) base = stored.trim().replace(/\/+$/, '');
      } catch {}
    }
  }
  if (!base && typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) {
    base = String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '');
  }
  return `${base}/api/logs/ingest`;
}

function getToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

const queue = [];
const dedupMap = new Map();
let flushTimer = null;
let initialized = false;

async function flushQueue(useKeepAlive = false) {
  if (isProduction() || queue.length === 0) return;
  const token = getToken();
  if (!token) {
    // Drop buffered events if unauthenticated to avoid 401 loops
    queue.length = 0;
    return;
  }

  const batch = queue.splice(0, 20);
  const url = resolveIngestUrl();

  try {
    await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Request-ID': generateRequestId(),
      },
      body: JSON.stringify({ logs: batch }),
      keepalive: useKeepAlive,
    });
  } catch {
    // Never crash the app if logging delivery fails
  }
}

function scheduleFlush() {
  if (isProduction() || flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushQueue(false);
  }, 2000);
}

function shouldPersistClientEvent(level) {
  if (isProduction()) return false;
  // Only transmit WARN, ERROR, and FATAL events to backend to keep logging lightweight
  return LEVELS[level] >= LEVELS.WARN;
}

export function logFrontendEvent({
  level = 'INFO',
  module = 'frontend',
  operation = 'event',
  message = '',
  requestId = null,
  httpMethod = null,
  endpoint = null,
  statusCode = null,
  durationMs = null,
  error = null,
  metadata = undefined,
} = {}) {
  // In production, application-level client logging is completely disabled (fast no-op)
  if (isProduction()) {
    return null;
  }

  const normalizedLevel = LEVELS[String(level).toUpperCase()]
    ? String(level).toUpperCase()
    : 'INFO';

  if (isProduction() && normalizedLevel === 'DEBUG') {
    return null;
  }

  const cleanMessage = redactStr(message || error?.message || 'Frontend event', 1000);
  const dedupKey = `${normalizedLevel}:${module}:${operation}:${cleanMessage}:${requestId || ''}`;
  const now = Date.now();
  const prev = dedupMap.get(dedupKey);
  if (prev && now - prev < 3000) {
    return null;
  }
  dedupMap.set(dedupKey, now);
  if (dedupMap.size > 200) {
    for (const [k, ts] of dedupMap.entries()) {
      if (now - ts > 3000) dedupMap.delete(k);
    }
  }

  const entry = {
    timestamp: new Date().toISOString(),
    environment: getFrontendEnvironment(),
    component: 'frontend',
    level: normalizedLevel,
    module: redactStr(module, 60),
    operation: redactStr(operation, 80),
    message: cleanMessage,
    requestId: requestId || null,
    httpMethod: httpMethod || null,
    endpoint: endpoint ? redactStr(endpoint, 200) : null,
    statusCode: typeof statusCode === 'number' ? statusCode : null,
    durationMs: typeof durationMs === 'number' ? Math.round(durationMs) : null,
    errorName: error?.name ? redactStr(error.name, 80) : null,
    stackTrace: error?.stack ? redactStr(error.stack, 3000) : null,
    metadata: metadata ? sanitizeObj(metadata) : undefined,
  };

  if (!isProduction()) {
    const tag = `[${entry.level}] [${entry.module}:${entry.operation}]${entry.requestId ? ` [${entry.requestId}]` : ''}`;
    if (normalizedLevel === 'ERROR' || normalizedLevel === 'FATAL') {
      console.error(tag, entry.message, entry.metadata || '');
    } else if (normalizedLevel === 'WARN') {
      console.warn(tag, entry.message);
    } else {
      console.log(tag, entry.message);
    }
  }

  if (shouldPersistClientEvent(normalizedLevel) && getToken()) {
    if (queue.length >= 100) queue.shift();
    queue.push(entry);
    if (normalizedLevel === 'ERROR' || normalizedLevel === 'FATAL' || queue.length >= 10) {
      void flushQueue(false);
    } else {
      scheduleFlush();
    }
  }

  return entry;
}

export function initGlobalErrorHandlers() {
  if (isProduction() || initialized || typeof window === 'undefined') return;
  initialized = true;

  window.addEventListener('error', (event) => {
    logFrontendEvent({
      level: 'ERROR',
      module: 'runtime',
      operation: 'uncaught_error',
      message: event.message || 'Uncaught window error',
      error: event.error,
      metadata: {
        filename: event.filename,
        lineno: event.lineno,
        colno: event.colno,
        route: window.location.pathname,
      },
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const err = reason instanceof Error ? reason : new Error(String(reason || 'Unhandled promise rejection'));
    logFrontendEvent({
      level: 'ERROR',
      module: 'runtime',
      operation: 'unhandled_rejection',
      message: err.message,
      error: err,
      metadata: { route: window.location.pathname },
    });
  });

  window.addEventListener('pagehide', () => {
    void flushQueue(true);
  });
}

export const logger = {
  debug: (module, operation, message, opts = {}) =>
    logFrontendEvent({ ...opts, level: 'DEBUG', module, operation, message }),
  info: (module, operation, message, opts = {}) =>
    logFrontendEvent({ ...opts, level: 'INFO', module, operation, message }),
  warn: (module, operation, message, opts = {}) =>
    logFrontendEvent({ ...opts, level: 'WARN', module, operation, message }),
  error: (module, operation, message, opts = {}) =>
    logFrontendEvent({ ...opts, level: 'ERROR', module, operation, message }),
  fatal: (module, operation, message, opts = {}) =>
    logFrontendEvent({ ...opts, level: 'FATAL', module, operation, message }),
  logBusinessAction: (module, operation, message, metadata = {}, requestId = null) =>
    logFrontendEvent({ level: 'INFO', module, operation, message, metadata, requestId }),
  flush: () => flushQueue(false),
};

export default logger;
