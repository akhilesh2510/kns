import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  Package, 
  ShoppingBag, 
  FileText, 
  FileCheck,
  AlertTriangle,
  Scissors,
  X,
  Factory,
  ShieldCheck,
  RotateCcw,
  Terminal
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { useOrders } from '../context/OrderContext';
import { usePurchaseOrders } from '../context/PurchaseOrderContext';
import { useAuth } from '../context/AuthContext';
import { useDb } from '../context/DbContext';

export const Sidebar = ({ activeTab, setActiveTab, isMobileOpen, onClose }) => {
  const { metrics, pendingInwards = [] } = useInventory();
  const { metrics: orderMetrics } = useOrders();
  const { purchaseOrders = [] } = usePurchaseOrders();
  const { currentUser, isAdmin, canViewReports, canAccessRejectedOrders } = useAuth();
  const { approvalQueue = [], rejectedOrders = [] } = useDb();

  const dbPendingInwardCount = approvalQueue.filter(r => r.requestType === 'INVENTORY_INWARD' && r.status === 'pending').length;
  const effectiveInwardCount = dbPendingInwardCount > 0 ? dbPendingInwardCount : pendingInwards.length;

  const dbPendingOrderCount = approvalQueue.filter(r => r.requestType === 'ORDER' && r.status === 'pending').length;
  const effectiveOrderCount = dbPendingOrderCount > 0 ? dbPendingOrderCount : (orderMetrics?.pendingApprovalCount || 0);

  const dbPendingPOCount = approvalQueue.filter(r => r.requestType === 'PURCHASE_ORDER' && r.status === 'pending').length;
  const pendingPOApprovalCount = purchaseOrders.filter(p => p.status === 'Pending Approval' || p.approvalStatus === 'Pending Approval').length;
  const effectivePOCount = dbPendingPOCount > 0 ? dbPendingPOCount : pendingPOApprovalCount;

  const [pendingPlanningCount, setPendingPlanningCount] = useState(() => {
    try {
      const raw = localStorage.getItem('kashi_nath_steel_planning_jobs_v5') || localStorage.getItem('ispat_steel_planning_jobs_v3');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(j => j.status === 'Pending Approval' || j.approvalStatus === 'Pending Approval').length;
        }
      }
    } catch (e) {}
    return 0;
  });

  useEffect(() => {
    const handleUpdate = () => {
      try {
        const raw = localStorage.getItem('kashi_nath_steel_planning_jobs_v5') || localStorage.getItem('ispat_steel_planning_jobs_v3');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setPendingPlanningCount(parsed.filter(j => j.status === 'Pending Approval' || j.approvalStatus === 'Pending Approval').length);
            return;
          }
        }
      } catch (e) {}
      setPendingPlanningCount(0);
    };

    window.addEventListener('storage', handleUpdate);
    window.addEventListener('planning_jobs_updated', handleUpdate);
    return () => {
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('planning_jobs_updated', handleUpdate);
    };
  }, []);

  const totalPendingApprovals = (approvalQueue || []).filter(r => r.status === 'pending' || !r.status).length;
  const totalRejectedOrders = (rejectedOrders || []).filter(r => r.status === 'rejected' || !r.status).length;

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'approvals',
      label: 'Approval Orders',
      icon: ShieldCheck,
      badge: totalPendingApprovals > 0 ? totalPendingApprovals : undefined,
      badgeColor: totalPendingApprovals > 0 ? 'var(--cta-text)' : undefined
    },
    ...(canAccessRejectedOrders ? [{
      id: 'rejected_orders',
      label: 'Rejected Orders',
      icon: RotateCcw,
      badge: totalRejectedOrders > 0 ? totalRejectedOrders : undefined,
      badgeColor: totalRejectedOrders > 0 ? 'var(--status-danger-text)' : undefined
    }] : []),
    {
      id: 'inventory',
      label: 'Inventory Items',
      icon: Package,
      badge: metrics.totalProductsCount,
    },
    { 
      id: 'orders', 
      label: 'Order Pipeline', 
      icon: ShoppingBag, 
    },
    { 
      id: 'purchase_orders', 
      label: 'Purchase Orders', 
      icon: FileCheck,
    },
    { 
      id: 'planning', 
      label: 'Production Planning', 
      icon: Scissors,
    },
    ...(canViewReports ? [{ 
      id: 'reports', 
      label: 'PDF Reports & Audit', 
      icon: FileText 
    }] : []),
    ...(isAdmin ? [{
      id: 'system_logs',
      label: 'System Logs',
      icon: Terminal
    }] : [])
  ];

  const handleSelectTab = (tabId) => {
    setActiveTab(tabId);
    if (onClose) onClose();
  };

  return (
    <>
      {/* Backdrop for Mobile */}
      <div 
        className={`sidebar-overlay ${isMobileOpen ? 'open' : ''}`}
        onClick={onClose}
      />

      <aside 
        className={`sidebar-container ${isMobileOpen ? 'open' : ''}`}
        style={{
          width: '270px',
          minWidth: '270px',
          backgroundColor: 'var(--bg-sidebar)',
          borderRight: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '1.5rem 1rem'
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Mobile Header in Drawer */}
          <div className="show-mobile" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '0.5rem', borderBottom: '1px solid var(--border-color)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Factory size={22} color="var(--cta-primary)" />
              <span style={{ fontWeight: '800', fontSize: '0.95rem', color: 'var(--text-primary)' }}>KASHI NATH STEELS</span>
            </div>
            <button
              onClick={onClose}
              className="btn btn-secondary"
              style={{ padding: '0.3rem 0.5rem' }}
            >
              <X size={18} />
            </button>
          </div>

          {/* Navigation Links */}
          <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {navItems.map(item => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleSelectTab(item.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.75rem 0.85rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: isActive ? 'var(--bg-subtle)' : 'transparent',
                    color: isActive ? 'var(--accent-text)' : 'var(--text-secondary)',
                    border: isActive ? '1px solid var(--bg-subtle-border)' : '1px solid transparent',
                    cursor: 'pointer',
                    fontWeight: isActive ? '700' : '500',
                    transition: 'all 0.15s ease',
                    textAlign: 'left',
                    width: '100%',
                    whiteSpace: 'nowrap'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                    <Icon size={19} style={{ flexShrink: 0 }} color={isActive ? 'var(--accent-text)' : 'var(--text-secondary)'} />
                    <span style={{ whiteSpace: 'nowrap' }}>{item.label}</span>
                  </div>
                  {item.badge !== undefined && (
                    <span 
                      className="badge badge-neutral" 
                      style={{ 
                        fontSize: '0.7rem',
                        padding: '0.2rem 0.55rem',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.25rem',
                        lineHeight: 1,
                        backgroundColor: item.badgeColor ? 'var(--cta-bg)' : undefined,
                        color: item.badgeColor || undefined,
                        borderColor: item.badgeColor ? 'var(--cta-border)' : undefined
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Quick Low Stock Alert Summary Card */}
          {metrics.lowStockCount > 0 && (
            <div 
              className="glass-card" 
              style={{ 
                padding: '1rem', 
                borderColor: 'var(--status-warning-border)',
                backgroundColor: 'var(--status-warning-bg)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
                <AlertTriangle size={18} color="var(--status-warning-text)" />
                <span style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--status-warning-text)' }}>
                  Stock Warning
                </span>
              </div>
              <p style={{ fontSize: '0.78rem', color: 'var(--text-primary)', marginBottom: '0.6rem' }}>
                {metrics.lowStockCount} {metrics.lowStockCount === 1 ? 'item is' : 'items are'} below minimum threshold.
              </p>
              <button
                onClick={() => handleSelectTab('inventory')}
                style={{
                  fontSize: '0.75rem',
                  fontWeight: '700',
                  color: 'var(--status-warning-text)',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  textDecoration: 'underline'
                }}
              >
                View Low Stock Items →
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
