/**
 * Kashi Nath Steels - Standalone Production Backend Server
 *
 * Runs as a standalone Node.js microservice compatible with Render, Railway,
 * Fly.io, Heroku, AWS, or any VPS/container platform.
 *
 * Exposes:
 * - GET  /api/health      (Health check)
 * - ALL  /api/auth/*      (Authentication endpoints via authHandler.js)
 * - ALL  /api/db/*        (Database endpoints via dbApiHandler.js)
 */

import 'dotenv/config';
import http from 'node:http';
import mongoose from 'mongoose';
import { connectDB } from '../models/db.js';
import { handleAuthRequest } from './authHandler.js';
import { handleDbApiRequest } from './dbApiHandler.js';
import { handleLogsRequest } from './logsHandler.js';
import { getEnvironmentName, logger, validateOrGenerateRequestId } from './logger.js';

const PORT = parseInt(process.env.PORT || '5000', 10);
const HOST = process.env.HOST || '0.0.0.0';
const APP_VERSION = process.env.RENDER_GIT_COMMIT?.slice(0, 7) || process.env.npm_package_version || '1.0.0';

function normalizeOrigin(val) {
  return String(val || '').trim().replace(/\/+$/, '');
}

function getCorsHeaders(req) {
  const allowedOriginEnv = process.env.ALLOWED_ORIGIN || '';
  const requestOrigin = normalizeOrigin(req.headers.origin || '');

  let origin = '*';
  if (allowedOriginEnv && allowedOriginEnv.trim()) {
    const list = allowedOriginEnv
      .split(',')
      .map((s) => normalizeOrigin(s))
      .filter(Boolean);
    if (list.includes('*')) {
      origin = requestOrigin || '*';
    } else if (requestOrigin && list.includes(requestOrigin)) {
      origin = requestOrigin;
    } else if (list.length > 0) {
      origin = list[0];
    }
  } else if (requestOrigin) {
    origin = requestOrigin;
  }

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, x-user-role, x-user-id, x-user-email, X-Request-ID, Cache-Control',
    'Access-Control-Expose-Headers': 'X-Request-ID',
    'Access-Control-Allow-Credentials': 'true',
    'Vary': 'Origin',
    'Access-Control-Max-Age': '86400',
  };
}

function parseJsonBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      // Protect against overly large payloads (> 10MB)
      if (body.length > 10 * 1024 * 1024) {
        req.destroy();
        resolve({});
      }
    });
    req.on('end', () => {
      if (!body || !body.trim()) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function sendResponse(res, statusCode, payload, corsHeaders, requestId) {
  const headers = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...corsHeaders,
  };
  if (requestId) {
    headers['X-Request-ID'] = requestId;
  }
  res.writeHead(statusCode, headers);
  res.end(JSON.stringify(payload));
}

async function checkDatabaseHealth() {
  const readyState = mongoose.connection.readyState;
  if (readyState !== 1 || !mongoose.connection.db) {
    return { connected: false, status: 'DISCONNECTED', pingMs: null, dbName: null };
  }
  const start = Date.now();
  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DB ping timeout')), 3000)),
    ]);
    return {
      connected: true,
      status: 'CONNECTED',
      pingMs: Date.now() - start,
      dbName: mongoose.connection.name || 'KNSPL',
    };
  } catch (err) {
    return {
      connected: false,
      status: 'DEGRADED',
      pingMs: Date.now() - start,
      dbName: mongoose.connection.name || null,
    };
  }
}

const server = http.createServer(async (req, res) => {
  const corsHeaders = getCorsHeaders(req);
  const requestId = validateOrGenerateRequestId(req.headers['x-request-id']);
  const startMs = Date.now();

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...corsHeaders, 'X-Request-ID': requestId, 'Content-Length': '0' });
    return res.end();
  }

  const rawUrl = req.url || '/';
  const urlPath = rawUrl.split('?')[0].replace(/\/+$/, '') || '/';

  // Health & readiness check endpoints
  if (urlPath === '/api/health' || urlPath === '/health' || urlPath === '/api/health/ready') {
    const dbHealth = await checkDatabaseHealth();
    const isHealthy = dbHealth.connected;
    return sendResponse(
      res,
      isHealthy ? 200 : 503,
      {
        status: isHealthy ? 'OK' : 'UNHEALTHY',
        service: 'Kashi Nath Steels API',
        environment: getEnvironmentName(),
        version: APP_VERSION,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        database: {
          status: dbHealth.status,
          pingMs: dbHealth.pingMs,
          dbName: dbHealth.dbName,
        },
        requestId,
      },
      corsHeaders,
      requestId
    );
  }

  const isAuthRoute = urlPath === '/api/auth' || urlPath.startsWith('/api/auth/');
  const isDbRoute = urlPath === '/api/db' || urlPath.startsWith('/api/db/');
  const isLogsRoute = urlPath === '/api/logs' || urlPath.startsWith('/api/logs/');

  if (!isAuthRoute && !isDbRoute && !isLogsRoute) {
    return sendResponse(
      res,
      404,
      {
        success: false,
        error: 'NOT_FOUND',
        message: `Endpoint not found: ${req.method} ${urlPath}`,
        requestId,
      },
      corsHeaders,
      requestId
    );
  }

  const body = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) ? await parseJsonBody(req) : {};
  const handlerFn = isAuthRoute
    ? handleAuthRequest
    : isLogsRoute
    ? handleLogsRequest
    : handleDbApiRequest;

  try {
    const result = await handlerFn({
      url: urlPath,
      rawUrl,
      method: req.method,
      headers: req.headers || {},
      body,
      requestId,
    });

    const durationMs = Date.now() - startMs;

    if (result && result.handled) {
      if (urlPath !== '/api/logs/ingest') {
        const level =
          result.statusCode >= 500 ? 'error' : result.statusCode >= 400 ? 'warn' : 'info';
        logger[level]('api', 'http_request', `${req.method} ${urlPath} -> ${result.statusCode}`, {
          requestId,
          httpMethod: req.method,
          endpoint: urlPath,
          statusCode: result.statusCode,
          durationMs,
        });
      }
      const payload =
        result.payload && typeof result.payload === 'object' && !result.payload.requestId
          ? { ...result.payload, requestId }
          : result.payload;
      return sendResponse(res, result.statusCode, payload, corsHeaders, requestId);
    }

    return sendResponse(
      res,
      404,
      {
        success: false,
        error: 'ROUTE_NOT_HANDLED',
        message: `No handler registered for ${req.method} ${urlPath}`,
        requestId,
      },
      corsHeaders,
      requestId
    );
  } catch (err) {
    const durationMs = Date.now() - startMs;
    logger.error('api', 'unhandled_exception', `Unhandled server error on ${req.method} ${urlPath}: ${err.message}`, {
      requestId,
      httpMethod: req.method,
      endpoint: urlPath,
      statusCode: 500,
      durationMs,
      error: err,
    });
    return sendResponse(
      res,
      500,
      {
        success: false,
        error: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred. Please share the Request ID with Admin.',
        requestId,
      },
      corsHeaders,
      requestId
    );
  }
});

// Initialize database connection and start listening
async function startServer() {
  logger.info('server', 'startup', 'Starting Kashi Nath Steels Standalone Backend Service', {
    metadata: { host: HOST, port: PORT, version: APP_VERSION, environment: getEnvironmentName() },
  });

  try {
    await connectDB();
  } catch (err) {
    logger.warn('server', 'startup_db_warning', `Server starting without initial DB connection: ${err.message}`);
  }

  server.listen(PORT, HOST, () => {
    logger.info('server', 'listening', `API Server listening on http://${HOST}:${PORT}`, {
      metadata: { port: PORT, environment: getEnvironmentName() },
    });
  });
}

// Graceful shutdown
async function shutdown(signal) {
  logger.info('server', 'shutdown', `Received ${signal}, shutting down server cleanly`);
  await logger.flush();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('uncaughtException', (err) => {
  logger.fatal('server', 'uncaught_exception', `Uncaught exception: ${err.message}`, { error: err });
  void logger.flush();
});
process.on('unhandledRejection', (reason) => {
  const err = reason instanceof Error ? reason : new Error(String(reason));
  logger.error('server', 'unhandled_rejection', `Unhandled promise rejection: ${err.message}`, { error: err });
});

startServer();

export default server;
