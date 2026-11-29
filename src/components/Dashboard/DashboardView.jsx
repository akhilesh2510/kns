import React, { useState } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useOrders } from '../../context/OrderContext';
import { usePurchaseOrders } from '../../context/PurchaseOrderContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { formatCurrency } from '../../utils/formatters';
import { ReceiveStockModal } from '../Inventory/ReceiveStockModal';
import { StockNotificationBanner } from '../Notifications/StockNotificationBanner';
import { DispatchNotificationBanner } from '../Notifications/DispatchNotificationBanner';
import { 
  AlertTriangle, 
  DollarSign, 
  ShoppingBag, 
  Download, 
  Truck, 
  TrendingUp, 
  ShieldCheck, 
  PackageCheck, 
  Printer,
  Clock,
  ArrowRight,
  Eye
} from 'lucide-react';
import { SalesOrderPrintModal } from '../Orders/SalesOrderPrintModal';

export const DashboardView = ({ onNavigate, onOpenPdfModal }) => {
  const { metrics, products, categories, pendingInwards = [] } = useInventory();
  const { metrics: orderMetrics, orders, checkMaterialAvailability, flagOrderCompleted, pendingApprovalCount } = useOrders();
  const { purchaseOrders = [] } = usePurchaseOrders();
  const { currentUser, isAdmin, isPurchase, isSales, canReceiveStock, canViewFinancials, canDownloadPdf, canAccessRejectedOrders } = useAuth();
  const { approvalQueue = [], rejectedOrders = [] } = useDb();

  const totalPendingApprovals = (approvalQueue || []).filter(
    (r) => r.status === 'pending' || r.status === 'PENDING_ADMIN_APPROVAL' || !r.status
  ).length;
  const totalRejectedOrders = (rejectedOrders || []).filter(r => r.status === 'rejected' || !r.status).length;

  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [selectedPrintOrder, setSelectedPrintOrder] = useState(null);

  // Category breakdown metrics
  const categoryStats = categories.map(cat => {
    const catProducts = products.filter(p => p.category === cat);
    const count = catProducts.length;
    const value = catProducts.reduce((sum, p) => sum + (p.quantity * p.unitPrice), 0);
    return { name: cat, count, value };
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Live Notifications */}
      <StockNotificationBanner onOpenReceiveModal={() => setIsReceiveModalOpen(true)} />
      <DispatchNotificationBanner />

      {/* Centralized Admin Action Alert: All Pending Approvals */}
      {isAdmin && totalPendingApprovals > 0 && (
        <div
          className="glass-card"
          style={{
            padding: '1.1rem 1.4rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.85rem',
            backgroundColor: 'var(--cta-bg)',
            border: '1.5px solid var(--cta-border)',
            boxShadow: 'var(--shadow-md)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--cta-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--cta-text)'
            }}>
              <ShieldCheck size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--cta-text)' }}>
                ⏳ Action Required: {totalPendingApprovals} Pending Request(s) in Centralized Approval Queue
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Pending Sales Orders, Purchase Orders, Inventory Inwards &amp; Production Plans are consolidated for review in one place.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('approvals')}
            className="btn btn-warning"
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.82rem',
              fontWeight: '800',
              gap: '0.4rem'
            }}
          >
            <span>Open Approval Queue</span>
            <ArrowRight size={15} />
          </button>
        </div>
      )}

      {/* Rejected Orders Alert for Admin & Purchase */}
      {canAccessRejectedOrders && totalRejectedOrders > 0 && (
        <div
          className="glass-card"
          style={{
            padding: '1.05rem 1.4rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.85rem',
            backgroundColor: 'var(--status-danger-bg)',
            border: '1.5px solid var(--status-danger-border)',
            boxShadow: 'var(--shadow-md)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--status-danger-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--status-danger-text)'
            }}>
              <AlertTriangle size={20} />
            </div>
            <div>
              <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--status-danger-text)' }}>
                🔄 Correction Required: {totalRejectedOrders} Rejected Request(s) in Rejected Requests Queue
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Review Admin rejection remarks, correct the transaction details, and resubmit for approval.
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('rejected_orders')}
            className="btn btn-danger"
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.82rem',
              fontWeight: '800',
              gap: '0.4rem'
            }}
          >
            <span>Open Rejected Requests</span>
            <ArrowRight size={15} />
          </button>
        </div>
      )}

      {/* RBAC Info & Action Header Banner */}
      <div 
        className="glass-card rbac-header-card" 
        style={{
          padding: '1.1rem 1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          background: 'var(--bg-subtle)',
          borderColor: 'var(--bg-subtle-border)',
          width: '100%',
          boxSizing: 'border-box'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.85rem', width: '100%', minWidth: 0 }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '50%',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--bg-subtle-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}>
            <ShieldCheck size={20} color="var(--accent-text)" />
          </div>
          <div style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>
            <div style={{ fontSize: '0.92rem', fontWeight: '800', color: 'var(--text-primary)' }}>
              {currentUser.name} • Role: <strong style={{ color: 'var(--accent-text)' }}>{currentUser.role}</strong>
            </div>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.4 }}>
              {isAdmin && 'Full ERP access across all modules: approve orders/POs/plans, inward shipments, execute cutting/slitting, dispatches & PDF reports.'}
              {isPurchase && !isAdmin && 'Purchase privileges: Create Purchase Orders, Receive Inward Stock & Production Plans (all sent for Admin approval), plus view access across inventory, orders & planning.'}
              {isSales && !isAdmin && 'Sales privileges: Create Sale Orders (sent for Admin approval) & Delivery Orders (DO), plus view access across inventory, orders & planning.'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', width: '100%', justifyContent: 'flex-start', marginTop: '0.25rem' }}>
          {canReceiveStock && (
            <button 
              onClick={() => setIsReceiveModalOpen(true)} 
              className="btn btn-success"
              style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem', flex: '1 1 auto', justifyContent: 'center' }}
            >
              <Truck size={16} />
              <span className="hide-mobile">Receive Stock Shipment</span>
              <span className="show-mobile">Receive Stock</span>
            </button>
          )}

          {onOpenPdfModal && (
            <button 
              onClick={onOpenPdfModal} 
              className="btn btn-secondary"
              style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem', flex: '1 1 auto', justifyContent: 'center' }}
            >
              <Download size={16} />
              <span className="hide-mobile">Export Stock PDF</span>
              <span className="show-mobile">Export PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div 
        className={`dashboard-kpi-grid ${canViewFinancials ? 'admin-grid' : 'regular-grid'}`}
      >
        {/* Metric 1: Total Steel Valuation */}
        {canViewFinancials && (
          <div className="glass-card glass-card-hover" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
                STEEL VALUATION (INR)
              </span>
              <div style={{ width: '36px', height: '36px', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--status-info-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <DollarSign size={20} color="var(--accent-text)" />
              </div>
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
              {formatCurrency(metrics.totalStockRetailValue)}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              {metrics.totalStockQuantity} Metric Tons (MT) total inventory
            </div>
          </div>
        )}

        {/* Metric 2: Stock Nearing Finish Alerts */}
        <div className="glass-card glass-card-hover" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
              NEARING FINISH ALERTS
            </span>
            <div style={{ width: '36px', height: '36px', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--status-danger-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <AlertTriangle size={20} color="var(--status-danger-text)" />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: '800', color: metrics.nearingFinishCount > 0 ? 'var(--status-danger-text)' : 'var(--text-primary)' }}>
            {metrics.nearingFinishCount} <span style={{ fontSize: '0.9rem', fontWeight: '600', color: 'var(--text-muted)' }}>materials</span>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            {metrics.outOfStockCount} steel items currently out of stock
          </div>
        </div>

        {/* Metric 3: Active Orders Pipeline */}
        <div className="glass-card glass-card-hover" style={{ padding: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <span style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
              ACTIVE ORDERS PIPELINE
            </span>
            <div style={{ width: '36px', height: '36px', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--cta-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ShoppingBag size={20} color="var(--cta-text)" />
            </div>
          </div>
          <div style={{ fontSize: '1.5rem', fontWeight: '800', color: 'var(--text-primary)' }}>
            {orderMetrics.activeOrdersCount} <span style={{ fontSize: '0.9rem', fontWeight: '600', color: 'var(--text-muted)' }}>pending fulfillment</span>
          </div>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            {orderMetrics.completedOrdersCount} orders flagged Completed
          </div>
        </div>

        {/* Metric 4: Gross Revenue */}
        {canViewFinancials && (
          <div className="glass-card glass-card-hover" style={{ padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
              <span style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-secondary)' }}>
                COMPLETED SALES REVENUE
              </span>
              <div style={{ width: '36px', height: '36px', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--status-success-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <TrendingUp size={20} color="var(--status-success-text)" />
              </div>
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
              {formatCurrency(orderMetrics.totalRevenue)}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              From fulfilled factory dispatches
            </div>
          </div>
        )}
      </div>

      {/* Main Grid */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: canViewFinancials ? 'repeat(auto-fit, minmax(280px, 1fr))' : '1fr',
        gap: '1.25rem'
      }}>
        {/* Left Column: Steel Category Valuation */}
        {canViewFinancials && (
          <div className="glass-card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                Steel Category Valuation
              </h3>
              <button onClick={() => onNavigate('inventory')} className="btn btn-outline" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}>
                View Inventory →
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {products.length === 0 ? (
                <div style={{ padding: '1.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <p style={{ margin: 0, fontSize: '0.85rem' }}>No inventory items currently in stock (0 MT).</p>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Ready for testing. Inward raw steel coils against a PO to populate stock.</p>
                </div>
              ) : (
                categoryStats.map(cat => {
                  const percentage = metrics.totalStockRetailValue > 0 
                    ? Math.round((cat.value / metrics.totalStockRetailValue) * 100) 
                    : 0;

                  return (
                    <div key={cat.name}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.35rem' }}>
                        <span style={{ fontWeight: '600', color: 'var(--text-primary)' }}>{cat.name}</span>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          {formatCurrency(cat.value)} ({cat.count} SKUs)
                        </span>
                      </div>
                      <div style={{
                        width: '100%',
                        height: '8px',
                        backgroundColor: 'var(--bg-input)',
                        borderRadius: 'var(--radius-full)',
                        overflow: 'hidden'
                      }}>
                        <div style={{
                          width: `${percentage}%`,
                          height: '100%',
                          background: 'linear-gradient(90deg, var(--accent-primary), var(--cta-primary))',
                          borderRadius: 'var(--radius-full)',
                          transition: 'width 0.5s ease'
                        }} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Right Column: Active Orders & Material Readiness */}
        <div className="glass-card" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: '700', color: 'var(--text-primary)' }}>
              Order Readiness & Fulfillment
            </h3>
            <button onClick={() => onNavigate('orders')} className="btn btn-outline" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}>
              Order Pipeline →
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {orders.length === 0 ? (
              <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <ShoppingBag size={32} style={{ opacity: 0.3, marginBottom: '0.5rem' }} />
                <p style={{ margin: 0, fontSize: '0.85rem' }}>No orders currently in the pipeline.</p>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>Ready for fresh testing. Create a Sales Order or Issue a PO to start.</p>
              </div>
            ) : (
              orders.slice(0, 4).map(order => {
              const { isFullyAvailable } = checkMaterialAvailability(order.items || []);
              const isPendingApproval = order.status === 'Pending Approval';
              const isCompleted = order.status === 'Completed' || order.status === 'Delivered';
              const isPartial = order.status === 'Partially Dispatched';

              return (
                <div 
                  key={order.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem 1rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-surface-muted)',
                    border: '1px solid var(--border-color)'
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                      {order.customerName}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {order.id} • {order.items.reduce((s, i) => s + i.quantity, 0)} MT
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <span className={`badge ${
                      isPendingApproval ? 'badge-warning' :
                      isCompleted ? 'badge-success' :
                      isPartial ? 'badge-warning' :
                      isFullyAvailable ? 'badge-info' : 'badge-danger'
                    }`}>
                      {isPendingApproval ? '⏳ Pending Approval' : isCompleted ? 'Completed' : isPartial ? 'Partially Dispatched' : isFullyAvailable ? 'Ready for Dispatch' : 'Shortage'}
                    </span>

                      <button
                        onClick={() => setSelectedPrintOrder(order)}
                        className="btn btn-outline"
                        title="Preview & Print Official Sales Order"
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem', gap: '0.25rem', borderColor: 'var(--accent-border)', color: 'var(--accent-text)' }}
                      >
                        <Printer size={13} />
                        <span>Print</span>
                      </button>

                    {isPendingApproval && isAdmin && (
                      <button
                        onClick={() => onNavigate('orders')}
                        className="btn btn-warning"
                        style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem' }}
                        title="Review and approve order in Order Pipeline"
                      >
                        Review
                      </button>
                    )}

                    {!isCompleted && !isPendingApproval && isFullyAvailable && isAdmin && (
                      <button
                        onClick={() => {
                          flagOrderCompleted(order.id);
                        }}
                        className="btn btn-success"
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
                      >
                        <PackageCheck size={13} /> Complete
                      </button>
                    )}
                  </div>
                </div>
              );
            }))}
          </div>
        </div>
      </div>

      {/* Receive Stock Modal */}
      <ReceiveStockModal
        isOpen={isReceiveModalOpen}
        onClose={() => setIsReceiveModalOpen(false)}
      />

      {/* Sales Order Print Modal */}
      <SalesOrderPrintModal
        isOpen={!!selectedPrintOrder}
        onClose={() => setSelectedPrintOrder(null)}
        order={selectedPrintOrder}
      />
    </div>
  );
};
