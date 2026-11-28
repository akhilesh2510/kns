import 'dotenv/config';
import { handleAuthRequest } from './authHandler.js';
import { handleDbApiRequest } from './dbApiHandler.js';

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

function sendJson(res, statusCode, data) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

export function dbApiPlugin() {
  return {
    name: 'vite-mongodb-api-plugin',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ? req.url.split('?')[0] : '';
        const isAuthRoute = url.startsWith('/api/auth/');
        const isDbRoute = url.startsWith('/api/db/');

        if (!isAuthRoute && !isDbRoute) {
          return next();
        }

        if (req.method === 'OPTIONS') {
          res.statusCode = 204;
          res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader(
            'Access-Control-Allow-Headers',
            'Content-Type, Authorization, x-user-role, x-user-id, x-user-email'
          );
          return res.end();
        }

        const body = req.method === 'POST' ? await parseJsonBody(req) : {};
        const handlerFn = isAuthRoute ? handleAuthRequest : handleDbApiRequest;
        const result = await handlerFn({
          url,
          method: req.method,
          headers: req.headers || {},
          body,
        });

        if (result.handled) {
          return sendJson(res, result.statusCode, result.payload);
        }

        return next();
      });
    },
  };
}

export default dbApiPlugin;
