import React, { useState, useEffect, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';
import { AuthProvider } from './context/AuthContext';
import { InventoryProvider } from './context/InventoryContext';
import { OrderProvider } from './context/OrderContext';
import { PurchaseOrderProvider } from './context/PurchaseOrderContext';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { DashboardView } from './components/Dashboard/DashboardView';
import { InventoryView } from './components/Inventory/InventoryView';
import { OrdersView } from './components/Orders/OrdersView';
import { PurchaseOrdersView } from './components/PurchaseOrders/PurchaseOrdersView';
import { PlanningView } from './components/Planning/PlanningView';
import { ReportsView } from './components/Reports/ReportsView';
import { ApprovalQueueView } from './components/Approvals/ApprovalQueueView';
import { RejectedOrdersView } from './components/Approvals/RejectedOrdersView';
import { ErrorBoundary } from './components/UI/ErrorBoundary';
import { initGlobalErrorHandlers } from './utils/logger';
import { useAuth } from './context/AuthContext';
import { clearAllAppData } from './utils/clearAppData';
import { DbProvider, useDb } from './context/DbContext';
import { DialogProvider } from './context/DialogContext';
import { DbToast } from './components/DB/DbToast';
import { DbStatusModal } from './components/DB/DbStatusModal';
import { LoginView } from './components/Auth/LoginView';
import { AccessRestrictedAlert } from './components/UI/AccessRestrictedAlert';
import { PageNotFoundView } from './components/UI/PageNotFoundView';
import { getStoredAuthToken } from './utils/api';
import { 
  parseTabFromUrl, 
  getDefaultTabForRole, 
  isTabPermittedForRole, 
  clearUrlRouteState 
} from './utils/navigation';

function AppContent() {
  const { isDbModalOpen, setIsDbModalOpen } = useDb();
  const { 
    isAuthenticated, 
    currentUser, 
    isAdmin, 
    isPurchase, 
    canDownloadPdf, 
    canViewReports, 
    canAccessRejectedOrders,
    canViewPurchaseOrders,
    showAccessRestricted 
  } = useAuth();

  // Track previous authentication state to detect fresh logins
  const prevAuthRef = useRef(isAuthenticated);

  // Initialize activeTab based on current auth session and permitted route
  const [activeTab, setActiveTab] = useState(() => {
    const hasAuth = localStorage.getItem('inventory_app_is_authenticated_v1') === 'true' && Boolean(getStoredAuthToken());
    let savedUser = null;
    try {
      const rawUser = localStorage.getItem('inventory_app_user');
      if (rawUser) savedUser = JSON.parse(rawUser);
    } catch {}

    if (hasAuth && savedUser) {
      const urlTab = parseTabFromUrl();
      if (urlTab && isTabPermittedForRole(urlTab, savedUser.role)) {
        return urlTab;
      }
      return getDefaultTabForRole(savedUser.role);
    }
    return null;
  });

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('inventory_app_theme') || 'dark';
  });
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  useEffect(() => {
    initGlobalErrorHandlers();
  }, []);

  // Handle fresh login: redirect user to their role-specific canonical default landing page
  useEffect(() => {
    if (!prevAuthRef.current && isAuthenticated) {
      const landingTab = getDefaultTabForRole(currentUser?.role);
      setActiveTab(landingTab);
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `#${landingTab}`);
      }
    } else if (prevAuthRef.current && !isAuthenticated) {
      // User logged out: clear tab and strip protected hash/query from URL
      setActiveTab(null);
      clearUrlRouteState();
    }
    prevAuthRef.current = isAuthenticated;
  }, [isAuthenticated, currentUser?.role]);

  // Ensure clean URL when unauthenticated (e.g. initial visit or logout)
  useEffect(() => {
    if (!isAuthenticated) {
      clearUrlRouteState();
    }
  }, [isAuthenticated]);

  // Synchronize activeTab with URL hash/history when authenticated
  useEffect(() => {
    if (isAuthenticated && activeTab && typeof window !== 'undefined') {
      const targetHash = `#${activeTab}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    }
  }, [isAuthenticated, activeTab]);

  // Centralized Route Guard: ensure active tab is permitted for the current user's role
  useEffect(() => {
    if (!isAuthenticated || !activeTab) return;
    if (!isTabPermittedForRole(activeTab, currentUser?.role)) {
      const defaultTab = getDefaultTabForRole(currentUser?.role);
      showAccessRestricted(
        `Your role (${currentUser?.role || 'User'}) does not have permission to access the requested module.`,
        'Access Restricted'
      );
      setActiveTab(defaultTab);
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `#${defaultTab}`);
      }
    }
  }, [activeTab, isAuthenticated, currentUser?.role, showAccessRestricted]);

  // Listen for direct URL, back/forward, and hash navigation
  useEffect(() => {
    const handleUrlChange = () => {
      if (!isAuthenticated) {
        clearUrlRouteState();
        return;
      }

      const urlTab = parseTabFromUrl();
      if (!urlTab) {
        const defaultTab = getDefaultTabForRole(currentUser?.role);
        setActiveTab(defaultTab);
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', `#${defaultTab}`);
        }
        return;
      }

      if (isTabPermittedForRole(urlTab, currentUser?.role)) {
        setActiveTab(urlTab);
      } else {
        const defaultTab = getDefaultTabForRole(currentUser?.role);
        showAccessRestricted(
          `Your role (${currentUser?.role || 'User'}) does not have permission to access the requested module.`,
          'Access Restricted'
        );
        setActiveTab(defaultTab);
        if (typeof window !== 'undefined') {
          window.history.replaceState(null, '', `#${defaultTab}`);
        }
      }
    };

    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, [isAuthenticated, currentUser?.role, showAccessRestricted]);

  // Automatically wipe previous orders and inventory on initial load for fresh testing
  useEffect(() => {
    const CLEAN_KEY = 'kashi_nath_wiped_for_testing_v1';
    if (!localStorage.getItem(CLEAN_KEY)) {
      clearAllAppData();
      window.location.reload();
      return;
    }

    // One-time purge of legacy mock report logs and archives
    const REPORT_CLEAN_KEY = 'kashi_nath_reports_cleared_mock_v1';
    if (!localStorage.getItem(REPORT_CLEAN_KEY)) {
      try {
        const rawDisp = localStorage.getItem('inventory_app_daily_dispatch_logs_v1');
        if (rawDisp) {
          const parsed = JSON.parse(rawDisp);
          if (Array.isArray(parsed)) {
            localStorage.setItem('inventory_app_daily_dispatch_logs_v1', JSON.stringify(parsed.filter(l => !String(l.id || '').startsWith('disp-log-'))));
          }
        }
        const rawProd = localStorage.getItem('inventory_app_daily_production_logs_v1');
        if (rawProd) {
          const parsed = JSON.parse(rawProd);
          if (Array.isArray(parsed)) {
            localStorage.setItem('inventory_app_daily_production_logs_v1', JSON.stringify(parsed.filter(l => !String(l.id || '').startsWith('prod-log-'))));
          }
        }
        const rawCoils = localStorage.getItem('inventory_app_fully_processed_coils_v1');
        if (rawCoils) {
          const parsed = JSON.parse(rawCoils);
          if (Array.isArray(parsed)) {
            localStorage.setItem('inventory_app_fully_processed_coils_v1', JSON.stringify(parsed.filter(c => !String(c.id || '').startsWith('proc-coil-'))));
          }
        }
        localStorage.removeItem('inventory_app_monthly_sales_archive_7years_v1');
        localStorage.setItem(REPORT_CLEAN_KEY, 'true');
      } catch (e) {
        localStorage.setItem(REPORT_CLEAN_KEY, 'true');
      }
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('inventory_app_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  if (!isAuthenticated) {
    return <LoginView theme={theme} toggleTheme={toggleTheme} />;
  }

  return (
    <div className="app-container">
      <Sidebar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab} 
        isMobileOpen={isMobileSidebarOpen}
        onClose={() => setIsMobileSidebarOpen(false)}
      />
      
      <div className="main-content">
        <Navbar
          onOpenPdfModal={() => setIsPdfModalOpen(true)}
          theme={theme}
          toggleTheme={toggleTheme}
          onToggleMobileSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
        />

        <main className="content-body">
          <ErrorBoundary>
            {activeTab === 'dashboard' && (
              <DashboardView
                onNavigate={(tab) => setActiveTab(tab)}
                onOpenPdfModal={() => setIsPdfModalOpen(true)}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryView
                isPdfModalOpen={isPdfModalOpen}
                setIsPdfModalOpen={setIsPdfModalOpen}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView onNavigateToPlanning={() => setActiveTab('planning')} />
            )}

            {activeTab === 'purchase_orders' && (isAdmin || isPurchase) && (
              <PurchaseOrdersView />
            )}

            {activeTab === 'planning' && (
              <PlanningView />
            )}

            {activeTab === 'approvals' && isAdmin && (
              <ApprovalQueueView />
            )}

            {(activeTab === 'rejected_orders' || activeTab === 'rejected_requests') && canAccessRejectedOrders && (
              <RejectedOrdersView />
            )}

            {activeTab === 'reports' && canViewReports && (
              <ReportsView />
            )}

            {!['dashboard', 'inventory', 'orders', 'purchase_orders', 'planning', 'approvals', 'rejected_orders', 'rejected_requests', 'reports'].includes(activeTab) && (
              <PageNotFoundView onGoHome={() => setActiveTab(getDefaultTabForRole(currentUser?.role))} />
            )}
          </ErrorBoundary>
        </main>
      </div>

      {/* Real-time DB Activity Toast, Access Restricted Alert, and Modal */}
      <AccessRestrictedAlert />
      <DbToast />
      <DbStatusModal isOpen={isDbModalOpen} onClose={() => setIsDbModalOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <DbProvider>
        <DialogProvider>
          <InventoryProvider>
            <OrderProvider>
              <PurchaseOrderProvider>
                <AppContent />
              </PurchaseOrderProvider>
            </OrderProvider>
          </InventoryProvider>
        </DialogProvider>
      </DbProvider>
    </AuthProvider>
  );
}
