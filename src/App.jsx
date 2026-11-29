import React, { useState, useEffect } from 'react';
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
import { parseTabFromUrl } from './utils/navigation';

function AppContent() {
  const { isDbModalOpen, setIsDbModalOpen } = useDb();
  const { isAuthenticated, isAdmin, canDownloadPdf, canViewReports, canAccessRejectedOrders } = useAuth();
  const [activeTab, setActiveTab] = useState(() => parseTabFromUrl());
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('inventory_app_theme') || 'dark';
  });
  const [isPdfModalOpen, setIsPdfModalOpen] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  useEffect(() => {
    initGlobalErrorHandlers();
  }, []);

  // Synchronize activeTab with URL hash/history
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const targetHash = `#${activeTab}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    }
  }, [activeTab]);

  // Listen for direct URL, back/forward, and hash navigation
  useEffect(() => {
    const handleUrlChange = () => {
      setActiveTab(parseTabFromUrl());
    };
    window.addEventListener('popstate', handleUrlChange);
    window.addEventListener('hashchange', handleUrlChange);
    return () => {
      window.removeEventListener('popstate', handleUrlChange);
      window.removeEventListener('hashchange', handleUrlChange);
    };
  }, []);

  useEffect(() => {
    if (activeTab === 'reports' && !canViewReports) {
      setActiveTab('dashboard');
    }
  }, [activeTab, canViewReports]);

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

            {activeTab === 'purchase_orders' && (
              <PurchaseOrdersView />
            )}

            {activeTab === 'planning' && (
              <PlanningView />
            )}

            {activeTab === 'approvals' && (
              <ApprovalQueueView />
            )}

            {(activeTab === 'rejected_orders' || activeTab === 'rejected_requests') && canAccessRejectedOrders && (
              <RejectedOrdersView />
            )}

            {activeTab === 'reports' && canViewReports && (
              <ReportsView />
            )}

            {!['dashboard', 'inventory', 'orders', 'purchase_orders', 'planning', 'approvals', 'rejected_orders', 'rejected_requests', 'reports'].includes(activeTab) && (
              <PageNotFoundView onGoHome={() => setActiveTab('dashboard')} />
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
    <DbProvider>
      <AuthProvider>
        <DialogProvider>
          <InventoryProvider>
            <OrderProvider>
              <PurchaseOrderProvider>
                <AppContent />
              </PurchaseOrderProvider>
            </OrderProvider>
          </InventoryProvider>
        </DialogProvider>
      </AuthProvider>
    </DbProvider>
  );
}
