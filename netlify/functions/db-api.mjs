import { handleAuthRequest } from '../../server/authHandler.js';
import { handleDbApiRequest } from '../../server/dbApiHandler.js';

export const config = {
  path: ['/api/db', '/api/db/*'],
  preferStatic: true,
};

function normalizeHeaders(headers) {
  const result = {};
  if (!headers) return result;
  if (typeof headers.forEach === 'function') {
    headers.forEach((value, key) => {
      result[key.toLowerCase()] = value;
    });
    return result;
  }
  for (const [key, value] of Object.entries(headers)) {
    result[key.toLowerCase()] = value;
  }
  return result;
}

function getCorsHeaders(reqHeaders) {
  const allowedOrigin = process.env.ALLOWED_ORIGIN || '';
  const requestOrigin = reqHeaders.origin || '';
  const origin = allowedOrigin
    ? allowedOrigin.split(',').map((s) => s.trim()).includes(requestOrigin)
      ? requestOrigin
      : allowedOrigin.split(',')[0].trim()
    : requestOrigin || '*';

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, x-user-role, x-user-id, x-user-email',
  };
}

function jsonResponse(statusCode, payload, reqHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status: statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...getCorsHeaders(reqHeaders),
    },
  });
}

function extractRoute(req, headers) {
  const urlObj = new URL(req.url);
  const candidate =
    headers['x-nf-original-path'] ||
    headers['x-rewrite-url'] ||
    headers['x-forwarded-uri'] ||
    urlObj.pathname;

  let route = candidate.replace(/\/+$/, '') || '/api/db';
  if (route.startsWith('/.netlify/functions/db-api')) {
    route = route.replace(/^\/\.netlify\/functions\/db-api/, '/api/db') || '/api/db';
  }
  return route.split('?')[0];
}

export default async function handler(req) {
  const normalizedHeaders = normalizeHeaders(req.headers);

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: getCorsHeaders(normalizedHeaders),
    });
  }

  const route = extractRoute(req, normalizedHeaders);

  let body = {};
  if (req.method === 'POST') {
    try {
      const text = await req.text();
      body = text ? JSON.parse(text) : {};
    } catch {
      body = {};
    }
  }

  try {
    const handlerFn = route.startsWith('/api/auth/')
      ? handleAuthRequest
      : handleDbApiRequest;

    const result = await handlerFn({
      url: route,
      rawUrl: req.url,
      method: req.method,
      headers: normalizedHeaders,
      body,
    });

    if (result.handled) {
      return jsonResponse(result.statusCode, result.payload, normalizedHeaders);
    }

    return jsonResponse(
      404,
      {
        success: false,
        message: `Unknown database API endpoint: ${route}`,
      },
      normalizedHeaders
    );
  } catch (err) {
    console.error('[Netlify DB API Error]', err.message);
    return jsonResponse(
      500,
      {
        success: false,
        message: `Internal server error: ${err.message}`,
      },
      normalizedHeaders
    );
  }
}
