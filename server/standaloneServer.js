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
import { connectDB } from '../models/db.js';
import { handleAuthRequest } from './authHandler.js';
import { handleDbApiRequest } from './dbApiHandler.js';

const PORT = parseInt(process.env.PORT || '5000', 10);
const HOST = process.env.HOST || '0.0.0.0';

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
      'Content-Type, Authorization, x-user-role, x-user-id, x-user-email, Cache-Control',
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

function sendResponse(res, statusCode, payload, corsHeaders) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
    ...corsHeaders,
  });
  res.end(JSON.stringify(payload));
}

const server = http.createServer(async (req, res) => {
  const corsHeaders = getCorsHeaders(req);

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { ...corsHeaders, 'Content-Length': '0' });
    return res.end();
  }

  const rawUrl = req.url || '/';
  const urlPath = rawUrl.split('?')[0].replace(/\/+$/, '') || '/';

  // Health check endpoint
  if (urlPath === '/api/health' || urlPath === '/health') {
    return sendResponse(
      res,
      200,
      {
        status: 'OK',
        service: 'Kashi Nath Steels API',
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      corsHeaders
    );
  }

  const isAuthRoute = urlPath === '/api/auth' || urlPath.startsWith('/api/auth/');
  const isDbRoute = urlPath === '/api/db' || urlPath.startsWith('/api/db/');

  if (!isAuthRoute && !isDbRoute) {
    return sendResponse(
      res,
      404,
      {
        success: false,
        error: 'NOT_FOUND',
        message: `Endpoint not found: ${req.method} ${urlPath}`,
      },
      corsHeaders
    );
  }

  const body = req.method === 'POST' ? await parseJsonBody(req) : {};
  const handlerFn = isAuthRoute ? handleAuthRequest : handleDbApiRequest;

  try {
    const result = await handlerFn({
      url: urlPath,
      method: req.method,
      headers: req.headers || {},
      body,
    });

    if (result && result.handled) {
      return sendResponse(res, result.statusCode, result.payload, corsHeaders);
    }

    return sendResponse(
      res,
      404,
      {
        success: false,
        error: 'ROUTE_NOT_HANDLED',
        message: `No handler registered for ${req.method} ${urlPath}`,
      },
      corsHeaders
    );
  } catch (err) {
    console.error(`[Server Error] ${req.method} ${urlPath}:`, err.message);
    return sendResponse(
      res,
      500,
      {
        success: false,
        error: 'INTERNAL_SERVER_ERROR',
        message: err.message,
      },
      corsHeaders
    );
  }
});

// Initialize database connection and start listening
async function startServer() {
  console.log('----------------------------------------------------');
  console.log('🏭 Kashi Nath Steels Standalone Backend Service');
  console.log('----------------------------------------------------');

  try {
    await connectDB();
    console.log('✅ MongoDB Atlas connected successfully.');
  } catch (err) {
    console.warn('⚠️  MongoDB connection notice:', err.message);
    console.warn('👉 Server starting with local/fallback handling until DB is available.');
  }

  server.listen(PORT, HOST, () => {
    console.log(`🚀 API Server running at: http://${HOST}:${PORT}`);
    console.log(`📡 Health Check: http://${HOST}:${PORT}/api/health`);
    console.log(`🔐 Auth Endpoints: http://${HOST}:${PORT}/api/auth/*`);
    console.log(`📦 DB Endpoints: http://${HOST}:${PORT}/api/db/*`);
    console.log('----------------------------------------------------');
  });
}

// Graceful shutdown
function shutdown() {
  console.log('\n🛑 Shutting down server...');
  server.close(() => {
    console.log('👋 Standalone server closed cleanly.');
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

startServer();

export default server;
