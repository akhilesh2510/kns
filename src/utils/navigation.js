/**
 * Navigation and URL-state synchronization helper for Kashi Nath Steels ERP.
 * Supports direct URL / hash navigation, query parameter mapping, role-based landing pages,
 * and clean history synchronization.
 */

export const VALID_TABS = new Set([
  'dashboard',
  'inventory',
  'orders',
  'purchase_orders',
  'planning',
  'approvals',
  'rejected_orders',
  'rejected_requests',
  'reports',
]);

export const TAB_ALIASES = {
  'purchase-orders': 'purchase_orders',
  'purchase_orders': 'purchase_orders',
  'rejected-orders': 'rejected_orders',
  'rejected_orders': 'rejected_orders',
  'rejected-requests': 'rejected_orders',
  'rejected_requests': 'rejected_orders',
  'order-pipeline': 'orders',
  'order_pipeline': 'orders',
  'sales-orders': 'orders',
  'sales_orders': 'orders',
  'production-planning': 'planning',
  'production_planning': 'planning',
  'approval-orders': 'approvals',
  'approval_orders': 'approvals',
  'admin-dashboard': 'dashboard',
  'admin_dashboard': 'dashboard',
};

/**
 * Normalizes user role to canonical 'Admin' | 'Purchase' | 'Sales'
 */
export function normalizeRole(role) {
  const norm = String(role || '').trim().toLowerCase();
  if (norm === 'admin') return 'Admin';
  if (norm === 'purchase' || norm === 'manager' || norm === 'inventory manager') return 'Purchase';
  if (norm === 'sales' || norm === 'worker' || norm === 'sales staff' || norm === 'viewer') return 'Sales';
  return 'Admin';
}

/**
 * Returns canonical default landing page for the specified role
 * Admin    -> 'dashboard' (Admin Dashboard)
 * Purchase -> 'purchase_orders' (Purchase Orders)
 * Sales    -> 'orders' (Sales Orders / Order Pipeline)
 */
export function getDefaultTabForRole(role) {
  const canon = normalizeRole(role);
  if (canon === 'Purchase') return 'purchase_orders';
  if (canon === 'Sales') return 'orders';
  return 'dashboard';
}

/**
 * Validates whether a tab/route is permitted for the given role
 */
export function isTabPermittedForRole(tab, role) {
  if (!tab) return false;
  const normTab = TAB_ALIASES[tab] || tab;
  const canon = normalizeRole(role);

  if (canon === 'Admin') {
    return VALID_TABS.has(normTab) || normTab === 'rejected_orders';
  }

  if (canon === 'Purchase') {
    // Admin-only modules are strictly forbidden for Purchase
    if (normTab === 'approvals' || normTab === 'reports') {
      return false;
    }
    return ['purchase_orders', 'rejected_orders', 'inventory', 'orders', 'planning', 'dashboard'].includes(normTab);
  }

  if (canon === 'Sales') {
    // Admin-only and Purchase-only modules are strictly forbidden for Sales
    if (['approvals', 'reports', 'purchase_orders', 'rejected_orders'].includes(normTab)) {
      return false;
    }
    return ['orders', 'inventory', 'planning', 'dashboard'].includes(normTab);
  }

  return false;
}

/**
 * Parses tab identifier from URL search param, hash, or pathname
 * Returns normalized canonical tab or null if no valid tab is found
 */
export function parseTabFromUrl() {
  if (typeof window === 'undefined') return null;

  // 1. Check URL query param ?tab=...
  try {
    const queryTab = new URLSearchParams(window.location.search).get('tab');
    if (queryTab) {
      const norm = TAB_ALIASES[queryTab.toLowerCase()] || queryTab.toLowerCase();
      if (VALID_TABS.has(norm)) return norm === 'rejected_requests' ? 'rejected_orders' : norm;
    }
  } catch {}

  // 2. Check hash
  try {
    const hash = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
    if (hash) {
      const norm = TAB_ALIASES[hash] || hash;
      if (VALID_TABS.has(norm)) return norm === 'rejected_requests' ? 'rejected_orders' : norm;
    }
  } catch {}

  // 3. Check pathname
  try {
    const pathname = window.location.pathname.replace(/^\/+/, '').split('/')[0].trim().toLowerCase();
    if (pathname && pathname !== 'index.html') {
      const norm = TAB_ALIASES[pathname] || pathname;
      if (VALID_TABS.has(norm)) return norm === 'rejected_requests' ? 'rejected_orders' : norm;
    }
  } catch {}

  return null;
}

/**
 * Strips hash and query parameters from the URL, restoring canonical base URL
 * using history.replaceState to prevent stale back-button restoration.
 */
export function clearUrlRouteState() {
  if (typeof window === 'undefined') return;
  try {
    const cleanUrl = window.location.pathname || '/';
    if (window.location.hash || window.location.search) {
      window.history.replaceState(null, '', cleanUrl);
    }
  } catch (e) {
    console.warn('[Navigation] Failed to clear URL state:', e);
  }
}
