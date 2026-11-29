import { getAuthenticatedUser } from './authHandler.js';
import {
  isProductionEnv,
  logger,
  persistIngestedFrontendLog,
  redactString,
  validateOrGenerateRequestId,
} from './logger.js';

const ALLOWED_LEVELS = new Set(['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL']);
const ALLOWED_ENVIRONMENTS = new Set(['development', 'production']);

// In-memory sliding window rate limiter for log ingestion
const ingestRateMap = new Map();

function checkRateLimit(map, key, maxRequests, windowMs) {
  const now = Date.now();
  const entry = map.get(key);
  if (!entry || now - entry.windowStart > windowMs) {
    map.set(key, { count: 1, windowStart: now });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

export async function handleLogsRequest({
  url,
  method,
  headers = {},
  body = {},
  requestId,
}) {
  const reqId = validateOrGenerateRequestId(requestId || headers['x-request-id']);
  const user = getAuthenticatedUser(headers);

  // POST /api/logs/ingest — Authenticated, rate-limited frontend error logging
  if (url === '/api/logs/ingest' && method === 'POST') {
    if (isProductionEnv()) {
      return {
        handled: true,
        statusCode: 200,
        payload: {
          success: true,
          disabled: true,
          message: 'Frontend log ingestion is disabled in production.',
          requestId: reqId,
        },
      };
    }

    if (!user) {
      return {
        handled: true,
        statusCode: 401,
        payload: {
          success: false,
          error: 'UNAUTHORIZED',
          message: 'Authentication required to ingest application logs.',
          requestId: reqId,
        },
      };
    }

    const rateKey = `${user.id || user.email || 'anon'}`;
    if (!checkRateLimit(ingestRateMap, rateKey, 60, 60 * 1000)) {
      return {
        handled: true,
        statusCode: 429,
        payload: {
          success: false,
          error: 'RATE_LIMITED',
          message: 'Log ingestion rate limit exceeded. Please slow down.',
          requestId: reqId,
        },
      };
    }

    const rawLogs = Array.isArray(body?.logs)
      ? body.logs.slice(0, 20)
      : body && typeof body === 'object' && body.message
      ? [body]
      : [];

    if (rawLogs.length === 0) {
      return {
        handled: true,
        statusCode: 400,
        payload: {
          success: false,
          error: 'INVALID_PAYLOAD',
          message: 'No valid log entries provided.',
          requestId: reqId,
        },
      };
    }

    let accepted = 0;
    for (const item of rawLogs) {
      if (!item || typeof item !== 'object') continue;
      const lvl = String(item.level || 'ERROR').toUpperCase();
      const safeLevel = ALLOWED_LEVELS.has(lvl) ? lvl : 'ERROR';
      const safeEnv = ALLOWED_ENVIRONMENTS.has(item.environment)
        ? item.environment
        : undefined;

      persistIngestedFrontendLog({
        level: safeLevel,
        component: 'frontend',
        environment: safeEnv,
        module: item.module || 'frontend',
        operation: item.operation || 'client_event',
        message: redactString(item.message || 'Frontend event', 1000),
        requestId: item.requestId ? validateOrGenerateRequestId(item.requestId) : reqId,
        httpMethod: item.httpMethod || null,
        endpoint: item.endpoint || null,
        statusCode: typeof item.statusCode === 'number' ? item.statusCode : null,
        durationMs: typeof item.durationMs === 'number' ? item.durationMs : null,
        error: {
          name: item.errorName || null,
          stackTrace: item.stackTrace || null,
        },
        metadata: item.metadata && typeof item.metadata === 'object' ? item.metadata : undefined,
        userRole: user.role,
        userId: user.id,
        timestamp: item.timestamp || undefined,
      });
      accepted += 1;
    }

    // Flush immediately if any ERROR or FATAL frontend log arrived
    if (rawLogs.some((l) => l?.level === 'ERROR' || l?.level === 'FATAL')) {
      void logger.flush();
    }

    return {
      handled: true,
      statusCode: 202,
      payload: {
        success: true,
        accepted,
        requestId: reqId,
      },
    };
  }

  // All UI-dashboard retrieval endpoints have been decommissioned in favor of file-based logging
  return {
    handled: true,
    statusCode: 404,
    payload: {
      success: false,
      error: 'ENDPOINT_DECOMMISSIONED',
      message: 'System Logs dashboard API has been removed. Logs are recorded to server files.',
      requestId: reqId,
    },
  };
}

export default handleLogsRequest;
