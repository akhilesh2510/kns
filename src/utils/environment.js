/**
 * Application environment configuration helper for Vite frontend.
 * Evaluates build-time environment flags without hardcoding.
 */

export const isDevelopment = () => {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    if (import.meta.env.DEV) return true;
    if (import.meta.env.MODE === 'development') return true;
    if (import.meta.env.PROD || import.meta.env.MODE === 'production') return false;
  }
  return false;
};

export const isProduction = () => {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    if (import.meta.env.PROD || import.meta.env.MODE === 'production') return true;
    if (import.meta.env.DEV || import.meta.env.MODE === 'development') return false;
  }
  return false;
};

/**
 * System Logs UI is restricted to development mode only.
 * In production environments, the navigation item and page are hidden and inaccessible.
 */
export const isSystemLogsEnabled = () => isDevelopment();
