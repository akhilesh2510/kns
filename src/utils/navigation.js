/**
 * Navigation and URL-state synchronization helper.
 * Supports direct URL / hash navigation, query parameter mapping, and history synchronization.
 */

const VALID_TABS = new Set([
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

const TAB_ALIASES = {
  'purchase-orders': 'purchase_orders',
  'rejected-orders': 'rejected_orders',
  'rejected-requests': 'rejected_orders',
  'rejected_requests': 'rejected_orders',
  'order-pipeline': 'orders',
  'order_pipeline': 'orders',
  'production-planning': 'planning',
  'production_planning': 'planning',
  'approval-orders': 'approvals',
  'approval_orders': 'approvals',
};

export function parseTabFromUrl() {
  if (typeof window === 'undefined') return 'dashboard';

  // 1. Check URL query param ?tab=...
  try {
    const queryTab = new URLSearchParams(window.location.search).get('tab');
    if (queryTab) {
      const norm = TAB_ALIASES[queryTab.toLowerCase()] || queryTab.toLowerCase();
      return VALID_TABS.has(norm) ? norm : norm;
    }
  } catch {}

  // 2. Check hash
  try {
    const hash = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
    if (hash) {
      const norm = TAB_ALIASES[hash] || hash;
      return VALID_TABS.has(norm) ? norm : norm;
    }
  } catch {}

  // 3. Check pathname
  try {
    const pathname = window.location.pathname.replace(/^\/+/, '').split('/')[0].trim().toLowerCase();
    if (pathname && pathname !== 'index.html') {
      const norm = TAB_ALIASES[pathname] || pathname;
      return VALID_TABS.has(norm) ? norm : norm;
    }
  } catch {}

  return 'dashboard';
}
