import http from 'node:http';
import mongoose from 'mongoose';
import { handleAuthRequest } from '../../server/authHandler.js';
import { handleDbApiRequest } from '../../server/dbApiHandler.js';

function parseBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (!raw || !raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
  });
}

/**
 * Creates a Supertest-compatible Node HTTP server wrapping the real
 * authHandler, dbApiHandler, and /api/health routes.
 */
export function createTestServer() {
  return http.createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    const urlPath = rawUrl.split('?')[0].replace(/\/+$/, '') || '/';
    const method = (req.method || 'GET').toUpperCase();

    const send = (statusCode, payload) => {
      res.statusCode = statusCode;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(payload));
    };

    try {
      if (urlPath === '/api/health' && method === 'GET') {
        return send(200, {
          status: 'OK',
          environment: 'test',
          database: {
            status: mongoose.connection.readyState === 1 ? 'CONNECTED' : 'DISCONNECTED',
            dbName: mongoose.connection.name || 'KNSPL_TESTING',
          },
        });
      }

      const body = method === 'GET' || method === 'HEAD' ? {} : await parseBody(req);

      if (urlPath.startsWith('/api/auth/')) {
        const result = await handleAuthRequest({
          url: urlPath,
          method,
          headers: req.headers,
          body,
        });
        return send(result.statusCode, result.payload);
      }

      if (urlPath.startsWith('/api/db/')) {
        const result = await handleDbApiRequest({
          url: urlPath,
          rawUrl,
          method,
          headers: req.headers,
          body,
        });
        return send(result.statusCode, result.payload);
      }

      return send(404, { success: false, error: 'NOT_FOUND', message: `Route ${urlPath} not found` });
    } catch (err) {
      return send(500, { success: false, error: err.message });
    }
  });
}
