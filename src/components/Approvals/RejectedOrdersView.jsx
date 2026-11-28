import React, { useState, useMemo } from 'react';
import {
  RotateCcw,
  Search,
  RefreshCw,
  Edit3,
  AlertTriangle,
  ShoppingBag,
  FileCheck,
  Package,
  Scissors,
  User,
  Calendar,
  ArrowUpDown,
  CheckCircle2,
  ShieldAlert,
  Eye,
  Clock,
} from 'lucide-react';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { EditRejectedOrderModal } from './EditRejectedOrderModal';
import { OrderDetailsModal } from './OrderDetailsModal';
import { CreateOrderModal } from '../Orders/CreateOrderModal';
import { CreatePurchaseOrderModal } from '../PurchaseOrders/CreatePurchaseOrderModal';
import { ReceiveStockModal } from '../Inventory/ReceiveStockModal';
import './ApprovalQueueView.css';

const MODULE_OPTIONS = [
  { id: 'ALL', label: 'All Modules' },
  { id: 'Purchase Orders', label: 'Purchase Orders' },
  { id: 'Sales / Orders', label: 'Sales / Orders' },
  { id: 'Inventory', label: 'Inventory' },
  { id: 'Production Planning', label: 'Production Planning' },
];

const getModuleBadgeStyle = (moduleName) => {
  switch (moduleName) {
    case 'Sales / Orders':
      return {
        bg: 'rgba(229, 139, 42, 0.16)',
        color: '#F5B95C',
        border: 'rgba(245, 185, 92, 0.42)',
        Icon: ShoppingBag,
      };
    case 'Purchase Orders':
      return {
        bg: 'rgba(59, 130, 246, 0.16)',
        color: '#60A5FA',
        border: 'rgba(96, 165, 250, 0.4)',
        Icon: FileCheck,
      };
    case 'Inventory':
      return {
        bg: 'rgba(46, 160, 67, 0.16)',
        color: '#56D364',
        border: 'rgba(46, 160, 67, 0.4)',
        Icon: Package,
      };
    case 'Production Planning':
      return {
        bg: 'rgba(168, 85, 247, 0.16)',
        color: '#C084FC',
        border: 'rgba(192, 132, 252, 0.4)',
        Icon: Scissors,
      };
    default:
      return {
        bg: 'var(--bg-surface-elevated)',
        color: 'var(--text-secondary)',
        border: 'var(--border-color)',
        Icon: AlertTriangle,
      };
  }
};

export const RejectedOrdersView = () => {
  const { rejectedOrders = [], approvalQueue = [], fetchRejectedOrders, fetchApprovalQueue, fetchDbData } = useDb();
  const { canAccessRejectedOrders, isAdmin } = useAuth();

  const [selectedModule, setSelectedModule] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [dateFilter, setDateFilter] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [detailTarget, setDetailTarget] = useState(null);

  if (!canAccessRejectedOrders) {
    return (
      <div className="glass-card" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
        <ShieldAlert size={42} color="var(--status-danger-text)" style={{ marginBottom: '0.75rem' }} />
        <h3 style={{ color: 'var(--status-danger-text)', fontWeight: '800' }}>Access Restricted</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
          Only Administrator and Purchase roles are authorized to view or edit rejected orders.
        </p>
      </div>
    );
  }

  const activeRejected = useMemo(() => {
    return (rejectedOrders || []).filter((r) => r.status === 'rejected' || !r.status);
  }, [rejectedOrders]);

  const resubmittedOrders = useMemo(() => {
    return (approvalQueue || []).filter(
      (r) => r.isResubmission && (r.status === 'pending' || !r.status)
    );
  }, [approvalQueue]);

  const moduleCounts = useMemo(() => {
    const counts = {
      ALL: activeRejected.length,
      'Purchase Orders': 0,
      'Sales / Orders': 0,
      Inventory: 0,
      'Production Planning': 0,
    };
    activeRejected.forEach((r) => {
      if (counts[r.module] !== undefined) counts[r.module]++;
    });
    return counts;
  }, [activeRejected]);

  const visibleOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeRejected
      .filter((r) => {
        if (selectedModule !== 'ALL' && r.module !== selectedModule) return false;
        if (dateFilter) {
          const rejDay = r.rejectedAt ? new Date(r.rejectedAt).toISOString().slice(0, 10) : '';
          if (rejDay !== dateFilter) return false;
        }
        if (!q) return true;
        return (
          String(r.referenceId || '').toLowerCase().includes(q) ||
          String(r.rejectedId || '').toLowerCase().includes(q) ||
          String(r.title || '').toLowerCase().includes(q) ||
          String(r.rejectionRemarks || '').toLowerCase().includes(q) ||
          String(r.requestedBy?.name || '').toLowerCase().includes(q) ||
          String(r.orderData?.vendorName || r.orderData?.customerName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const tA = new Date(a.rejectedAt || 0).getTime();
        const tB = new Date(b.rejectedAt || 0).getTime();
        return sortOrder === 'newest' ? tB - tA : tA - tB;
      });
  }, [activeRejected, selectedModule, searchTerm, sortOrder, dateFilter]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await fetchRejectedOrders();
      await fetchApprovalQueue();
      await fetchDbData();
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <div className="aq-root">
      {/* Header */}
      <div className="aq-header">
        <div className="aq-header-left">
          <div
            className="aq-header-icon"
            style={{
              backgroundColor: 'var(--status-danger-bg)',
              borderColor: 'var(--status-danger-border)',
              color: 'var(--status-danger-text)',
            }}
          >
            <RotateCcw size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
                Rejected Orders Queue
              </h2>
              <span
                className={`badge ${activeRejected.length > 0 ? 'badge-danger' : 'badge-success'}`}
                style={{ fontSize: '0.74rem', fontWeight: '800' }}
              >
                {activeRejected.length} Awaiting Correction
              </span>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
              Review Admin rejection remarks, correct the existing order details, and resubmit for approval without duplicating records.
            </p>
          </div>
        </div>

        <div className="aq-header-actions">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="btn btn-secondary"
            style={{ padding: '0.5rem 0.9rem', fontSize: '0.82rem', fontWeight: '700' }}
          >
            <RefreshCw size={15} className={isRefreshing ? 'spin' : ''} />
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Module Filter Pills */}
      <div className="aq-module-filters">
        {MODULE_OPTIONS.map((mod) => {
          const isActive = selectedModule === mod.id;
          const count = moduleCounts[mod.id] || 0;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setSelectedModule(mod.id)}
              className={`btn ${isActive ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem', fontWeight: '800', gap: '0.4rem' }}
            >
              <span>{mod.label}</span>
              <span
                style={{
                  fontSize: '0.72rem',
                  padding: '0.1rem 0.45rem',
                  borderRadius: '999px',
                  backgroundColor: isActive ? 'rgba(0,0,0,0.22)' : 'var(--bg-input)',
                  color: isActive ? 'inherit' : 'var(--text-secondary)',
                }}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search, Date Filter & Sort Toolbar */}
      <div className="glass-card aq-toolbar">
        <div className="aq-search-wrap">
          <Search
            size={17}
            color="var(--text-muted)"
            style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by order no, PO no, remarks, vendor, customer..."
            className="input-field"
            style={{ paddingLeft: '2.4rem' }}
          />
        </div>

        <div className="aq-sort-wrap" style={{ flexWrap: 'wrap' }}>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="input-field"
            style={{ width: 'auto', minWidth: '145px' }}
            title="Filter by rejection date"
          />
          <ArrowUpDown size={15} color="var(--text-muted)" />
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="select-field"
            style={{ width: 'auto', minWidth: '175px' }}
          >
            <option value="newest">Newest Rejected First</option>
            <option value="oldest">Oldest Rejected First</option>
          </select>
        </div>
      </div>

      {/* Rejected Orders List */}
      {visibleOrders.length === 0 ? (
        <div className="glass-card aq-empty-state">
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--status-success-text)',
            }}
          >
            <CheckCircle2 size={26} />
          </div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
            {activeRejected.length === 0
              ? 'No Rejected Orders Awaiting Correction'
              : 'No Matching Rejected Orders'}
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '420px' }}>
            {activeRejected.length === 0
              ? 'All rejected orders have been corrected and resubmitted for approval.'
              : 'Try adjusting your search query, date, or module filter.'}
          </p>
        </div>
      ) : (
        <div className="aq-list">
          {visibleOrders.map((rej) => {
            const modStyle = getModuleBadgeStyle(rej.module);
            const ModIcon = modStyle.Icon;
            const data = rej.orderData || {};
            const party = data.vendorName || data.customerName || data.supplierName || '';
            const amount = parseFloat(data.totalAmount || 0);

            return (
              <div
                key={rej.rejectedId}
                className="aq-card"
                style={{ borderLeft: '4px solid var(--status-danger-text)' }}
              >
                <div className="aq-card-top">
                  <div className="aq-card-identity">
                    <div className="aq-badges-row">
                      <span
                        className="badge"
                        style={{
                          backgroundColor: modStyle.bg,
                          color: modStyle.color,
                          border: `1px solid ${modStyle.border}`,
                          fontSize: '0.72rem',
                          fontWeight: '800',
                        }}
                      >
                        <ModIcon size={12} />
                        <span>{rej.module}</span>
                      </span>

                      <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>
                        Rejected • Rev #{rej.revisionNumber || 1}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                      <strong
                        style={{
                          fontSize: '1.02rem',
                          fontWeight: '800',
                          color: 'var(--accent-text)',
                          fontFamily: 'monospace',
                        }}
                      >
                        {rej.referenceId}
                      </strong>
                      <span style={{ fontSize: '0.92rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                        {rej.title}
                      </span>
                    </div>
                  </div>

                  {amount > 0 && (
                    <div style={{ fontSize: '1.05rem', fontWeight: '900', color: 'var(--accent-primary)', fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(amount)}
                    </div>
                  )}
                </div>

                {/* Admin Rejection Remarks Box */}
                <div
                  style={{
                    padding: '0.75rem 0.95rem',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--status-danger-bg)',
                    border: '1px solid var(--status-danger-border)',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.55rem',
                    fontSize: '0.82rem',
                  }}
                >
                  <AlertTriangle size={16} color="var(--status-danger-text)" style={{ flexShrink: 0, marginTop: '2px' }} />
                  <div>
                    <strong style={{ color: 'var(--status-danger-text)' }}>Admin Rejection Remarks: </strong>
                    <span style={{ color: 'var(--text-primary)', fontWeight: '600' }}>{rej.rejectionRemarks}</span>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="aq-card-meta-grid">
                  {party && (
                    <div className="aq-meta-item">
                      <span className="aq-meta-label">Party / Supplier</span>
                      <span className="aq-meta-value">{party}</span>
                    </div>
                  )}
                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Rejected By</span>
                    <span className="aq-meta-value" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <User size={13} color="var(--status-danger-text)" />
                      <span>{rej.rejectedBy?.name || 'Admin'}</span>
                    </span>
                  </div>
                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Rejection Date</span>
                    <span className="aq-meta-value" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Calendar size={13} color="var(--text-muted)" />
                      <span>{formatDate(rej.rejectedAt)}</span>
                    </span>
                  </div>
                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Requested By</span>
                    <span className="aq-meta-value">
                      {rej.requestedBy?.name || 'Staff'} ({rej.requestedBy?.role || 'User'})
                    </span>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="aq-card-footer">
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Status: Awaiting correction &amp; resubmission
                  </span>
                  <div className="aq-actions">
                    <button
                      type="button"
                      onClick={() => setDetailTarget({ rejectedId: rej.rejectedId, referenceId: rej.referenceId })}
                      className="btn btn-secondary"
                      style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem', fontWeight: '700', gap: '0.35rem' }}
                    >
                      <Eye size={15} />
                      <span>Show Details</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingOrder(rej)}
                      className="btn btn-warning"
                      style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.4rem' }}
                    >
                      <Edit3 size={15} />
                      <span>Edit &amp; Resubmit</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Resubmitted Orders Awaiting Admin Approval (with Show Details) */}
      {resubmittedOrders.length > 0 && (
        <div
          className="glass-card"
          style={{
            padding: '1.1rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.85rem',
            border: '1.5px solid var(--cta-border)',
            backgroundColor: 'var(--cta-bg)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--cta-text)', margin: 0 }}>
                🔄 Resubmitted Orders Awaiting Admin Approval ({resubmittedOrders.length})
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {isAdmin
                  ? 'Click Show Details to inspect the complete corrected order, compare changes, and Approve or Reject.'
                  : 'Resubmitted orders awaiting final Admin review.'}
              </span>
            </div>
            <span className="badge badge-warning" style={{ fontSize: '0.72rem' }}>
              <Clock size={12} />
              <span>{resubmittedOrders.length} Awaiting Decision</span>
            </span>
          </div>

          <div className="aq-list">
            {resubmittedOrders.map((req) => (
              <div key={req.requestId} className="aq-card" style={{ borderLeft: '4px solid var(--accent-primary)' }}>
                <div className="aq-card-top">
                  <div className="aq-card-identity">
                    <div className="aq-badges-row">
                      <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
                        {req.module}
                      </span>
                      <span className="badge badge-warning" style={{ fontSize: '0.7rem', fontWeight: '800' }}>
                        RESUBMITTED • REV #{req.revisionNumber || 1}
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                      <strong style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--accent-text)', fontFamily: 'monospace' }}>
                        {req.referenceId}
                      </strong>
                      <span style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                        {req.title}
                      </span>
                    </div>
                    {req.previousRejectionRemarks && (
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        Previous Rejection: "{req.previousRejectionRemarks}"
                      </div>
                    )}
                  </div>

                  <div className="aq-actions">
                    <button
                      type="button"
                      onClick={() => setDetailTarget({ requestId: req.requestId, referenceId: req.referenceId })}
                      className="btn btn-primary"
                      style={{ padding: '0.48rem 1rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.4rem' }}
                    >
                      <Eye size={15} />
                      <span>Show Details</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Edit & Resubmit Modal */}
      {editingOrder && (() => {
        const closeEditor = () => setEditingOrder(null);
        const type = String(editingOrder.requestType || '').toUpperCase();
        if (type === 'ORDER' || (!type && editingOrder.module === 'Sales / Orders')) {
          return <CreateOrderModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
        }
        if (type === 'PURCHASE_ORDER' || (!type && editingOrder.module === 'Purchase Orders')) {
          return <CreatePurchaseOrderModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
        }
        if (type === 'INVENTORY_INWARD' || (!type && editingOrder.module === 'Inventory')) {
          return <ReceiveStockModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
        }
        return <EditRejectedOrderModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
      })()}

      {/* Full Order Details Modal */}
      <OrderDetailsModal
        isOpen={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        requestId={detailTarget?.requestId}
        rejectedId={detailTarget?.rejectedId}
        referenceId={detailTarget?.referenceId}
      />
    </div>
  );
};
