/**
 * Utility to completely clear all application data (orders, inventory, POs, planning, logs)
 * for fresh clean testing.
 */

export const APP_STORAGE_KEYS = [
  'kashi_nath_steel_orders_v5',
  'ispat_steel_orders_v4',
  'inventory_app_products_v4',
  'inventory_app_products',
  'inventory_app_categories_v4',
  'inventory_app_categories',
  'inventory_app_archived_coils_v1',
  'inventory_app_inward_logs_v4',
  'inventory_app_inward_logs',
  'kashi_nath_steel_purchase_orders_v3',
  'kashi_nath_steel_planning_jobs_v5',
  'ispat_steel_planning_jobs_v3',
  'kashi_nath_steel_deleted_ledger_keys_v1',
  'kashi_nath_steel_ledger_overrides_v1',
  'pending_production_order',
  'inventory_app_daily_dispatch_logs_v1',
  'inventory_app_daily_production_logs_v1',
  'inventory_app_fully_processed_coils_v1',
  'inventory_app_monthly_sales_archive_7years_v1',
  'inventory_app_customers_v1',
  'inventory_app_db_synced_items_v1',
  'inventory_app_db_logs_v1'
];

export const clearAllAppData = () => {
  try {
    APP_STORAGE_KEYS.forEach(key => {
      localStorage.removeItem(key);
    });
    // Mark as intentionally cleared for testing
    localStorage.setItem('kashi_nath_wiped_for_testing_v1', 'true');
    return true;
  } catch (err) {
    console.error('Error clearing app data:', err);
    return false;
  }
};
