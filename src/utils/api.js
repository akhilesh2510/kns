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
    ...extraHeaders,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function safeFetchJson(url, options = {}) {
  let res;
  try {
    res = await fetch(url, options);
  } catch (err) {
    throw new Error('Network connection failed. Unable to reach the server. Please check your internet connection.');
  }

  const contentType = res.headers.get('content-type') || '';

  if (!contentType.includes('application/json')) {
    const text = await res.text();
    const isHtml =
      text.trim().toLowerCase().startsWith('<!doctype') ||
      text.trim().toLowerCase().startsWith('<html') ||
      text.includes('<html');
    const err = new Error(
      isHtml || res.status === 404
        ? `Backend API endpoint unavailable (${res.status}). Ensure backend functions or standalone server are running.`
        : `Server returned non-JSON response (${res.status}).`
    );
    err.status = res.status;
    err.isHtml = isHtml;
    throw err;
  }

  const data = await res.json();
  return { res, data };
}
