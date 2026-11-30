import { generateRequestId, logger } from './logger.js';

export const AUTH_TOKEN_STORAGE_KEY = 'inventory_app_auth_token_v1';
export const API_BASE_URL_STORAGE_KEY = 'inventory_app_api_base_url';

/**
 * Resolves the backend API base URL in priority order:
 * 1. Runtime window global: window.__API_BASE_URL__
 * 2. User-configured localStorage: localStorage.getItem('inventory_app_api_base_url')
 * 3. Vite build-time environment variable: import.meta.env.VITE_API_BASE_URL
 * 4. Empty string (relative paths when frontend & backend share domain)
 */
export function getApiBaseUrl() {
  if (typeof window !== 'undefined') {
    if (window.__API_BASE_URL__ && typeof window.__API_BASE_URL__ === 'string') {
      return window.__API_BASE_URL__.trim().replace(/\/+$/, '');
    }
    try {
      const stored = localStorage.getItem(API_BASE_URL_STORAGE_KEY);
      if (stored && stored.trim()) {
        return stored.trim().replace(/\/+$/, '');
      }
    } catch {
      // Ignore localStorage errors
    }
  }

  if (
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    import.meta.env.VITE_API_BASE_URL
  ) {
    return String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '');
  }

  return '';
}

export const API_BASE_URL = getApiBaseUrl();

export function apiUrl(path) {
  const base = getApiBaseUrl();
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export function getStoredAuthToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function getAuthHeaders(extraHeaders = {}) {
  const token = getStoredAuthToken();
  return {
    'X-Request-ID': generateRequestId(),
    ...extraHeaders,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function authenticatedFetch(path, options = {}) {
  const url = path.startsWith('http') ? path : apiUrl(path);
  const headers = getAuthHeaders(options.headers || {});
  return fetch(url, { ...options, headers });
}

export async function safeFetchJson(url, options = {}) {
  const existingHeaders = options.headers || {};
  const requestId =
    existingHeaders['X-Request-ID'] ||
    existingHeaders['x-request-id'] ||
    options.requestId ||
    generateRequestId();

  const mergedOptions = {
    ...options,
    headers: {
      ...existingHeaders,
      'X-Request-ID': requestId,
    },
  };

  const method = (mergedOptions.method || 'GET').toUpperCase();
  const isLogEndpoint = String(url).includes('/api/logs/ingest');
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  let res;
  try {
    res = await fetch(url, mergedOptions);
  } catch (err) {
    const durationMs =
      (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime;
    if (!isLogEndpoint) {
      logger.error('api_client', 'network_error', `Network failure on ${method} ${url}: ${err.message}`, {
        requestId,
        httpMethod: method,
        endpoint: String(url),
        durationMs,
        error: err,
      });
    }
    const netErr = new Error(
      `Network connection failed (Request ID: ${requestId}). Unable to reach the server.`
    );
    netErr.requestId = requestId;
    throw netErr;
  }

  const durationMs =
    (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startTime;
  const responseRequestId = res.headers.get('X-Request-ID') || requestId;
  const contentType = res.headers.get('content-type') || '';

  if (!contentType.includes('application/json')) {
    const text = await res.text();
    const isHtml =
      text.trim().toLowerCase().startsWith('<!doctype') ||
      text.trim().toLowerCase().startsWith('<html') ||
      text.includes('<html');
    const err = new Error(
      isHtml || res.status === 404
        ? `Backend API endpoint unavailable (${res.status}). Request ID: ${responseRequestId}`
        : `Server returned non-JSON response (${res.status}). Request ID: ${responseRequestId}`
    );
    err.status = res.status;
    err.isHtml = isHtml;
    err.requestId = responseRequestId;
    if (!isLogEndpoint) {
      logger.error('api_client', 'non_json_response', err.message, {
        requestId: responseRequestId,
        httpMethod: method,
        endpoint: String(url),
        statusCode: res.status,
        durationMs,
      });
    }
    throw err;
  }

  const data = await res.json();
  if (!res.ok && !isLogEndpoint) {
    logger.warn('api_client', 'api_request_failed', `${method} ${url} failed with HTTP ${res.status}: ${data?.message || data?.error || 'Request failed'}`, {
      requestId: data?.requestId || responseRequestId,
      httpMethod: method,
      endpoint: String(url),
      statusCode: res.status,
      durationMs,
      metadata: { errorCode: data?.error },
    });
  }
  return { res, data, requestId: data?.requestId || responseRequestId };
}
