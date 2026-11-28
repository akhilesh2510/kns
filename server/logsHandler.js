import mongoose from 'mongoose';
import { connectDB } from '../models/db.js';
import { ApplicationLog } from '../models/ApplicationLog.js';
import { getAuthenticatedUser } from './authHandler.js';
import {
  logger,
  persistIngestedFrontendLog,
  redactString,
  validateOrGenerateRequestId,
} from './logger.js';

const ALLOWED_LEVELS = new Set(['DEBUG', 'INFO', 'WARN', 'ERROR', 'FATAL']);
const ALLOWED_COMPONENTS = new Set(['frontend', 'backend']);
const ALLOWED_ENVIRONMENTS = new Set(['development', 'production']);

// In-memory sliding window rate limiters
const ingestRateMap = new Map();
const queryRateMap = new Map();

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

function parseQueryParams(rawUrl = '') {
  const idx = rawUrl.indexOf('?');
  if (idx === -1) return new URLSearchParams();
  return new URLSearchParams(rawUrl.slice(idx + 1));
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildQuickFilterCondition(quickFilter) {
  switch (quickFilter) {
    case 'errors':
      return { level: { $in: ['ERROR', 'FATAL'] } };
    case 'critical':
      return { level: 'FATAL' };
    case 'failed_api':
      return {
        $or: [
          { statusCode: { $gte: 400 } },
          { operation: { $in: ['api_error', 'api_request_failed', 'network_error'] } },
        ],
      };
    case 'auth':
      return {
        $or: [
          { module: 'auth' },
          { endpoint: { $regex: /\/api\/auth\//i } },
          { statusCode: { $in: [401, 403] } },
        ],
      };
    case 'database':
      return {
        $or: [
          { module: { $in: ['mongodb', 'database', 'db'] } },
          { operation: { $regex: /mongo|db_|database/i } },
        ],
      };
    case 'approvals':
      return {
        $or: [
          { module: { $in: ['approval_queue', 'orders', 'purchase_orders', 'rejected_orders'] } },
          { operation: { $regex: /approve|reject|resubmit/i } },
        ],
        level: { $in: ['WARN', 'ERROR', 'FATAL'] },
      };
    default:
      return null;
  }
}

export async function handleLogsRequest({
  url,
  rawUrl = '',
  method,
  headers = {},
  body = {},
  requestId,
}) {
  const reqId = validateOrGenerateRequestId(requestId || headers['x-request-id']);
  const user = getAuthenticatedUser(headers);

  // POST /api/logs/ingest — Authenticated frontend log ingestion
  if (url === '/api/logs/ingest' && method === 'POST') {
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

  // All log retrieval endpoints are strictly Admin-only
  if (!user) {
    return {
      handled: true,
      statusCode: 401,
      payload: {
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Authentication required to access system logs.',
        requestId: reqId,
      },
    };
  }

  if (user.role !== 'Admin') {
    logger.warn('logs', 'unauthorized_access', 'Non-admin user attempted to access System Logs', {
      requestId: reqId,
      endpoint: url,
      httpMethod: method,
      statusCode: 403,
      userRole: user.role,
      userId: user.id,
    });
    return {
      handled: true,
      statusCode: 403,
      payload: {
        success: false,
        error: 'FORBIDDEN',
        message: 'Access denied. System Logs & Monitoring is restricted to Admin users only.',
        requestId: reqId,
      },
    };
  }

  if (!checkRateLimit(queryRateMap, user.id || 'admin', 120, 60 * 1000)) {
    return {
      handled: true,
      statusCode: 429,
      payload: {
        success: false,
        error: 'RATE_LIMITED',
        message: 'Too many log queries. Please wait a moment.',
        requestId: reqId,
      },
    };
  }

  // Ensure DB is connected for log queries
  try {
    if (mongoose.connection.readyState !== 1) {
      await connectDB();
    }
  } catch (err) {
    return {
      handled: true,
      statusCode: 503,
      payload: {
        success: false,
        error: 'DATABASE_UNAVAILABLE',
        message: 'MongoDB is currently unavailable to query logs.',
        requestId: reqId,
      },
    };
  }

  const params = parseQueryParams(rawUrl || url);

  // GET /api/logs/stats — Aggregated overview metrics for Admin dashboard
  if (url === '/api/logs/stats' && method === 'GET') {
    const envFilter = params.get('environment');
    const matchStage =
      envFilter && ALLOWED_ENVIRONMENTS.has(envFilter)
        ? { environment: envFilter }
        : {};

    const [
      totalEvents,
      totalErrors,
      totalWarnings,
      criticalErrors,
      failedApiRequests,
      byModuleAgg,
      recentCritical,
    ] = await Promise.all([
      ApplicationLog.countDocuments(matchStage),
      ApplicationLog.countDocuments({
        ...matchStage,
        level: { $in: ['ERROR', 'FATAL'] },
      }),
      ApplicationLog.countDocuments({ ...matchStage, level: 'WARN' }),
      ApplicationLog.countDocuments({ ...matchStage, level: 'FATAL' }),
      ApplicationLog.countDocuments({
        ...matchStage,
        $or: [
          { statusCode: { $gte: 400 } },
          { operation: { $in: ['api_error', 'api_request_failed', 'network_error'] } },
        ],
      }),
      ApplicationLog.aggregate([
        { $match: { ...matchStage, level: { $in: ['ERROR', 'FATAL'] } } },
        { $group: { _id: '$module', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
      ]),
      ApplicationLog.find({ ...matchStage, level: { $in: ['ERROR', 'FATAL'] } })
        .sort({ timestamp: -1 })
        .limit(5)
        .lean(),
    ]);

    return {
      handled: true,
      statusCode: 200,
      payload: {
        success: true,
        requestId: reqId,
        stats: {
          totalEvents,
          totalErrors,
          totalWarnings,
          criticalErrors,
          failedApiRequests,
          topErrorModules: byModuleAgg.map((m) => ({
            module: m._id || 'unknown',
            count: m.count,
          })),
          recentErrors: recentCritical,
        },
      },
    };
  }

  // GET /api/logs/by-request — Fetch all correlated logs for a Request ID
  if (url === '/api/logs/by-request' && method === 'GET') {
    const targetReqId = String(params.get('requestId') || '').trim();
    if (!targetReqId || !/^[a-zA-Z0-9._-]{4,80}$/.test(targetReqId)) {
      return {
        handled: true,
        statusCode: 400,
        payload: {
          success: false,
          error: 'INVALID_REQUEST_ID',
          message: 'A valid requestId query parameter is required.',
          requestId: reqId,
        },
      };
    }

    const correlated = await ApplicationLog.find({ requestId: targetReqId })
      .sort({ timestamp: 1 })
      .limit(100)
      .lean();

    return {
      handled: true,
      statusCode: 200,
      payload: {
        success: true,
        requestId: reqId,
        targetRequestId: targetReqId,
        logs: correlated,
      },
    };
  }

  // GET /api/logs — Paginated, filtered log explorer
  if (url === '/api/logs' && method === 'GET') {
    const query = {};
    const andConditions = [];

    const level = params.get('level');
    if (level && ALLOWED_LEVELS.has(level.toUpperCase())) {
      query.level = level.toUpperCase();
    }

    const component = params.get('component');
    if (component && ALLOWED_COMPONENTS.has(component.toLowerCase())) {
      query.component = component.toLowerCase();
    }

    const environment = params.get('environment');
    if (environment && ALLOWED_ENVIRONMENTS.has(environment.toLowerCase())) {
      query.environment = environment.toLowerCase();
    }

    const mod = params.get('module');
    if (mod && mod.trim() && mod.trim().length <= 60) {
      query.module = mod.trim();
    }

    const reqIdFilter = params.get('requestId');
    if (reqIdFilter && reqIdFilter.trim()) {
      const safeReq = reqIdFilter.trim().slice(0, 80);
      query.requestId = { $regex: escapeRegex(safeReq), $options: 'i' };
    }

    const startDate = params.get('startDate');
    const endDate = params.get('endDate');
    if (startDate || endDate) {
      const tsRange = {};
      if (startDate) {
        const d = new Date(startDate);
        if (!Number.isNaN(d.getTime())) tsRange.$gte = d;
      }
      if (endDate) {
        const d = new Date(endDate);
        if (!Number.isNaN(d.getTime())) {
          // Include entire end date if date-only string provided
          if (/^\d{4}-\d{2}-\d{2}$/.test(endDate.trim())) {
            d.setUTCHours(23, 59, 59, 999);
          }
          tsRange.$lte = d;
        }
      }
      if (Object.keys(tsRange).length > 0) {
        query.timestamp = tsRange;
      }
    }

    const quickFilter = params.get('quickFilter');
    if (quickFilter) {
      const qfCond = buildQuickFilterCondition(quickFilter);
      if (qfCond) andConditions.push(qfCond);
    }

    const search = params.get('search');
    if (search && search.trim()) {
      const safeSearch = escapeRegex(search.trim().slice(0, 120));
      andConditions.push({
        $or: [
          { message: { $regex: safeSearch, $options: 'i' } },
          { module: { $regex: safeSearch, $options: 'i' } },
          { operation: { $regex: safeSearch, $options: 'i' } },
          { endpoint: { $regex: safeSearch, $options: 'i' } },
          { requestId: { $regex: safeSearch, $options: 'i' } },
          { errorName: { $regex: safeSearch, $options: 'i' } },
        ],
      });
    }

    if (andConditions.length > 0) {
      query.$and = andConditions;
    }

    const page = Math.max(1, parseInt(params.get('page') || '1', 10) || 1);
    const limit = Math.min(100, Math.max(5, parseInt(params.get('limit') || '25', 10) || 25));
    const skip = (page - 1) * limit;

    const sortBy = params.get('sortBy') === 'level' ? 'level' : 'timestamp';
    const sortOrder = params.get('sortOrder') === 'asc' ? 1 : -1;

    const [logs, total] = await Promise.all([
      ApplicationLog.find(query)
        .sort({ [sortBy]: sortOrder, timestamp: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ApplicationLog.countDocuments(query),
    ]);

    return {
      handled: true,
      statusCode: 200,
      payload: {
        success: true,
        requestId: reqId,
        logs,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    };
  }

  return { handled: false };
}

export default handleLogsRequest;
