import 'dotenv/config';
import { handleAuthRequest } from './authHandler.js';
import { handleDbApiRequest } from './dbApiHandler.js';
import { handleLogsRequest } from './logsHandler.js';
import { logger, validateOrGenerateRequestId } from './logger.js';
import mongoose from 'mongoose';

function parseJsonBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function sendJson(res, statusCode, data, requestId) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  if (requestId) {
    res.setHeader('X-Request-ID', requestId);
  }
  res.end(JSON.stringify(data));
}

export function dbApiPlugin() {
  return {
    name: 'vite-mongodb-api-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const rawUrl = req.url || '';
        const url = rawUrl ? rawUrl.split('?')[0].replace(/\/+$/, '') || '/' : '';
        const isHealthRoute = url === '/api/health' || url === '/api/health/ready';
        const isAuthRoute = url.startsWith('/api/auth/');
        const isDbRoute = url.startsWith('/api/db/');
        const isLogsRoute = url === '/api/logs' || url.startsWith('/api/logs/');

        if (!isHealthRoute && !isAuthRoute && !isDbRoute && !isLogsRoute) {
          return next();
        }

        const requestId = validateOrGenerateRequestId(req.headers['x-request-id']);
        const startMs = Date.now();

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
          res.setHeader(
            'Access-Control-Allow-Headers',
            'Content-Type, Authorization, x-user-role, x-user-id, x-user-email, X-Request-ID'
          );
          res.setHeader('Access-Control-Expose-Headers', 'X-Request-ID');
          res.setHeader('X-Request-ID', requestId);
          return res.end();
        }

        if (isHealthRoute) {
          const isDbConnected = mongoose.connection.readyState === 1;
          return sendJson(
            res,
            isDbConnected ? 200 : 503,
            {
              status: isDbConnected ? 'OK' : 'UNHEALTHY',
              service: 'Kashi Nath Steels API (Vite Dev)',
              environment: 'development',
              uptimeSeconds: Math.floor(process.uptime()),
              timestamp: new Date().toISOString(),
              database: {
                status: isDbConnected ? 'CONNECTED' : 'DISCONNECTED',
                dbName: isDbConnected ? mongoose.connection.name || 'KNSPL' : null,
              },
              requestId,
            },
            requestId
          );
        }

        const body = req.method === 'POST' ? await parseJsonBody(req) : {};
        const handlerFn = isAuthRoute
          ? handleAuthRequest
          : isLogsRoute
          ? handleLogsRequest
          : handleDbApiRequest;

        try {
          const result = await handlerFn({
            url,
            rawUrl,
            method: req.method,
            headers: req.headers || {},
            body,
            requestId,
          });

          const durationMs = Date.now() - startMs;
          if (result && result.handled) {
            if (url !== '/api/logs/ingest') {
              const level = result.statusCode >= 500 ? 'error' : result.statusCode >= 400 ? 'warn' : 'info';
              logger[level]('api', 'http_request', `${req.method} ${url} -> ${result.statusCode}`, {
                requestId,
                httpMethod: req.method,
                endpoint: url,
                statusCode: result.statusCode,
                durationMs,
              });
            }
            return sendJson(res, result.statusCode, result.payload, requestId);
          }

          return next();
        } catch (err) {
          const durationMs = Date.now() - startMs;
          logger.error('api', 'unhandled_exception', `Unhandled error in ${req.method} ${url}: ${err.message}`, {
            requestId,
            httpMethod: req.method,
            endpoint: url,
            statusCode: 500,
            durationMs,
            error: err,
          });
          return sendJson(
            res,
            500,
            {
              success: false,
              error: 'INTERNAL_SERVER_ERROR',
              message: 'An unexpected internal error occurred.',
              requestId,
            },
            requestId
          );
        }
      });
    },
  };
}

export default dbApiPlugin;
