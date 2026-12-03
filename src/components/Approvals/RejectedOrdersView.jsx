import React, { useState, useMemo, useEffect, useCallback } from 'react';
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
  Trash2,
  Filter,
  Loader2,
} from 'lucide-react';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Modal } from '../UI/Modal';
import { EditRejectedOrderModal } from './EditRejectedOrderModal';
import { OrderDetailsModal } from './OrderDetailsModal';
import { CreateOrderModal } from '../Orders/CreateOrderModal';
import { CreatePurchaseOrderModal } from '../PurchaseOrders/CreatePurchaseOrderModal';
import { ReceiveStockModal } from '../Inventory/ReceiveStockModal';
import { ProductModal } from '../Inventory/ProductModal';
import './ApprovalQueueView.css';

const REQUEST_TYPE_OPTIONS = [
  { id: 'ALL', label: 'All Requests' },
  { id: 'INVENTORY_EDIT', label: 'Inventory Edit' },
  { id: 'INVENTORY_DELETE', label: 'Inventory Delete' },
  { id: 'PURCHASE_ORDER', label: 'Purchase Orders' },
  { id: 'ORDER', label: 'Sales Orders' },
  { id: 'INVENTORY_INWARD', label: 'Inward Stock' },
  { id: 'PRODUCTION_PLAN', label: 'Production Planning' },
];

const STATUS_FILTER_OPTIONS = [
  { id: 'ALL', label: 'All Statuses' },
  { id: 'rejected', label: 'Awaiting Correction' },
  { id: 'resubmitted', label: 'Resubmitted' },
];

const getTypeLabel = (requestType, moduleName) => {
  switch (requestType) {
    case 'INVENTORY_EDIT':
      return 'Inventory Edit';
    case 'INVENTORY_DELETE':
      return 'Inventory Delete';
    case 'INVENTORY_INWARD':
      return 'Inward Stock';
    case 'PURCHASE_ORDER':
      return 'Purchase Order';
    case 'ORDER':
      return 'Sales Order';
    case 'PRODUCTION_PLAN':
      return 'Production Planning';
    default:
      return moduleName || 'Request';
  }
};

const getTypeBadgeStyle = (requestType, moduleName) => {
  switch (requestType) {
    case 'INVENTORY_EDIT':
      return {
        bg: 'rgba(234, 179, 8, 0.16)',
        color: '#ca8a04',
        border: 'rgba(234, 179, 8, 0.42)',
        Icon: Edit3,
      };
    case 'INVENTORY_DELETE':
      return {
        bg: 'rgba(239, 68, 68, 0.16)',
        color: '#dc2626',
        border: 'rgba(239, 68, 68, 0.42)',
        Icon: Trash2,
      };
    case 'INVENTORY_INWARD':
      return {
        bg: 'rgba(46, 160, 67, 0.16)',
        color: '#56D364',
        border: 'rgba(46, 160, 67, 0.4)',
        Icon: Package,
      };
    case 'PURCHASE_ORDER':
      return {
        bg: 'rgba(59, 130, 246, 0.16)',
        color: '#60A5FA',
        border: 'rgba(96, 165, 250, 0.4)',
        Icon: FileCheck,
      };
    case 'ORDER':
      return {
        bg: 'rgba(229, 139, 42, 0.16)',
        color: '#F5B95C',
        border: 'rgba(245, 185, 92, 0.42)',
        Icon: ShoppingBag,
      };
    case 'PRODUCTION_PLAN':
      return {
        bg: 'rgba(168, 85, 247, 0.16)',
        color: '#C084FC',
        border: 'rgba(192, 132, 252, 0.4)',
        Icon: Scissors,
      };
    default:
      if (moduleName === 'Inventory') {
        return {
          bg: 'rgba(46, 160, 67, 0.16)',
          color: '#56D364',
          border: 'rgba(46, 160, 67, 0.4)',
          Icon: Package,
        };
      }
      return {
        bg: 'var(--bg-surface-elevated)',
        color: 'var(--text-secondary)',
        border: 'var(--border-color)',
        Icon: AlertTriangle,
      };
  }
};

export const RejectedOrdersView = () => {
  const { rejectedOrders = [], approvalQueue = [], fetchRejectedOrders, fetchApprovalQueue, fetchDbData, resubmitRejectedOrder } = useDb();
  const { canAccessRejectedOrders, isAuthenticated, currentUser, isAdmin } = useAuth();

  const [selectedType, setSelectedType] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('rejected'); // Default to showing items needing correction
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [dateFilter, setDateFilter] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [editingOrder, setEditingOrder] = useState(null);
  const [detailTarget, setDetailTarget] = useState(null);

  // Deletion Review Modal State
  const [deleteReviewOrder, setDeleteReviewOrder] = useState(null);
  const [deleteResubmitNotes, setDeleteResubmitNotes] = useState('');
  const [isSubmittingDeleteResubmit, setIsSubmittingDeleteResubmit] = useState(false);

  const loadRejectedData = useCallback(async () => {
    if (!isAuthenticated || !canAccessRejectedOrders) return;
    setIsLoading(true);
    setLoadError('');
    try {
      await fetchRejectedOrders();
    } catch (err) {
      setLoadError(err?.message || 'Failed to load rejected requests from server.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, canAccessRejectedOrders, fetchRejectedOrders]);

  useEffect(() => {
    if (isAuthenticated && canAccessRejectedOrders) {
      loadRejectedData();
    }
  }, [isAuthenticated, canAccessRejectedOrders, currentUser?.role, loadRejectedData]);

  const allRejectedList = rejectedOrders || [];

  const activeRejectedCount = useMemo(() => {
    return allRejectedList.filter((r) => r.status === 'rejected' || !r.status).length;
  }, [allRejectedList]);

  const resubmittedCount = useMemo(() => {
    return allRejectedList.filter((r) => r.status === 'resubmitted').length;
  }, [allRejectedList]);

  // Counts per request type for the quick filter pills
  const typeCounts = useMemo(() => {
    const counts = { ALL: activeRejectedCount };
    REQUEST_TYPE_OPTIONS.forEach((opt) => {
      if (opt.id !== 'ALL') {
        counts[opt.id] = allRejectedList.filter((r) => {
          const isActive = r.status === 'rejected' || !r.status;
          if (!isActive) return false;
          if (r.requestType === opt.id) return true;
          if (!r.requestType) {
            if (opt.id === 'ORDER' && r.module === 'Sales / Orders') return true;
            if (opt.id === 'PURCHASE_ORDER' && r.module === 'Purchase Orders') return true;
            if (opt.id === 'INVENTORY_INWARD' && r.module === 'Inventory') return true;
            if (opt.id === 'PRODUCTION_PLAN' && r.module === 'Production Planning') return true;
          }
          return false;
        }).length;
      }
    });
    return counts;
  }, [allRejectedList, activeRejectedCount]);

  const resubmittedOrdersFromQueue = useMemo(() => {
    return (approvalQueue || []).filter(
      (r) => r.isResubmission && (r.status === 'pending' || r.status === 'PENDING_ADMIN_APPROVAL' || !r.status)
    );
  }, [approvalQueue]);

  const visibleOrders = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allRejectedList
      .filter((r) => {
        // Status Filter
        if (selectedStatus === 'rejected') {
          if (r.status !== 'rejected' && r.status) return false;
        } else if (selectedStatus === 'resubmitted') {
          if (r.status !== 'resubmitted') return false;
        }

        // Request Type Filter
        if (selectedType !== 'ALL') {
          if (r.requestType !== selectedType) {
            if (selectedType === 'ORDER' && r.module !== 'Sales / Orders') return false;
            else if (selectedType === 'PURCHASE_ORDER' && r.module !== 'Purchase Orders') return false;
            else if (selectedType === 'INVENTORY_INWARD' && r.module !== 'Inventory') return false;
            else if (selectedType === 'PRODUCTION_PLAN' && r.module !== 'Production Planning') return false;
            else if (selectedType === 'INVENTORY_EDIT' && r.requestType !== 'INVENTORY_EDIT') return false;
            else if (selectedType === 'INVENTORY_DELETE' && r.requestType !== 'INVENTORY_DELETE') return false;
          }
        }

        // Date Filter (IST business date)
        if (dateFilter) {
          const rejDay = r.rejectedAt
            ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(r.rejectedAt))
            : '';
          if (rejDay !== dateFilter) return false;
        }

        if (!q) return true;
        const prodName =
          r.orderData?.proposedData?.name ||
          r.orderData?.originalData?.name ||
          r.orderData?.name ||
          '';

        return (
          String(r.referenceId || '').toLowerCase().includes(q) ||
          String(r.rejectedId || '').toLowerCase().includes(q) ||
          String(r.originalRequestId || '').toLowerCase().includes(q) ||
          String(r.title || '').toLowerCase().includes(q) ||
          String(r.rejectionRemarks || '').toLowerCase().includes(q) ||
          String(r.requestedBy?.name || '').toLowerCase().includes(q) ||
          String(r.rejectedBy?.name || '').toLowerCase().includes(q) ||
          String(prodName).toLowerCase().includes(q) ||
          String(r.orderData?.vendorName || r.orderData?.customerName || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const tA = new Date(a.rejectedAt || 0).getTime();
        const tB = new Date(b.rejectedAt || 0).getTime();
        return sortOrder === 'newest' ? tB - tA : tA - tB;
      });
  }, [allRejectedList, selectedType, selectedStatus, searchTerm, sortOrder, dateFilter]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setLoadError('');
    try {
      await fetchRejectedOrders();
      await fetchApprovalQueue();
      await fetchDbData();
    } catch (err) {
      setLoadError(err?.message || 'Failed to refresh rejected requests.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleResubmitDeletion = async () => {
    if (!deleteReviewOrder) return;
    setIsSubmittingDeleteResubmit(true);
    try {
      const updatedData = {
        ...deleteReviewOrder.orderData,
        resubmitJustification: deleteResubmitNotes,
      };
      const res = await resubmitRejectedOrder(deleteReviewOrder.rejectedId, updatedData, {
        notes: deleteResubmitNotes,
      });
      if (res && res.success) {
        setDeleteReviewOrder(null);
        setDeleteResubmitNotes('');
      }
    } finally {
      setIsSubmittingDeleteResubmit(false);
    }
  };

  if (!canAccessRejectedOrders) {
    return (
      <div className="glass-card" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
        <ShieldAlert size={42} color="var(--status-danger-text)" style={{ marginBottom: '0.75rem' }} />
        <h3 style={{ color: 'var(--status-danger-text)', fontWeight: '800' }}>Access Restricted</h3>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem' }}>
          Only Administrator and Purchase roles are authorized to view or edit rejected requests.
        </p>
      </div>
    );
  }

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
                Rejected Requests
              </h2>
              <span
                className={`badge ${activeRejectedCount > 0 ? 'badge-danger' : 'badge-success'}`}
                style={{ fontSize: '0.74rem', fontWeight: '800' }}
              >
                {activeRejectedCount} Awaiting Correction
              </span>
              {resubmittedCount > 0 && (
                <span className="badge badge-warning" style={{ fontSize: '0.74rem', fontWeight: '800' }}>
                  {resubmittedCount} Resubmitted
                </span>
              )}
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
              Review Admin rejection remarks, correct the transaction details, and resubmit for approval without duplicating records.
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

      {/* Quick Filter Pills by Request Type */}
      <div className="aq-module-filters">
        {REQUEST_TYPE_OPTIONS.map((opt) => {
          const isActive = selectedType === opt.id;
          const count = typeCounts[opt.id] || 0;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSelectedType(opt.id)}
              className={`btn ${isActive ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem', fontWeight: '800', gap: '0.4rem' }}
            >
              <span>{opt.label}</span>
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

      {/* Search, Status, Date Filter & Sort Toolbar */}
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
            placeholder="Search by request ID, reference, remarks, party, or item..."
            className="input-field"
            style={{ paddingLeft: '2.4rem' }}
          />
        </div>

        <div className="aq-sort-wrap" style={{ flexWrap: 'wrap' }}>
          {/* Status Filter Dropdown */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="select-field"
            style={{ width: 'auto', minWidth: '165px' }}
            title="Filter by rejection status"
          >
            <option value="rejected">Status: Awaiting Correction</option>
            <option value="resubmitted">Status: Resubmitted</option>
            <option value="ALL">Status: All Statuses</option>
          </select>

          {/* Date Filter */}
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="input-field"
            style={{ width: 'auto', minWidth: '145px' }}
            title="Filter by rejection date"
          />

          {/* Sort Order */}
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

      {/* Rejected Requests List */}
      {isLoading && allRejectedList.length === 0 ? (
        <div className="glass-card aq-empty-state">
          <Loader2 size={28} className="spin" color="var(--accent-primary)" />
          <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
            Loading Rejected Requests...
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '420px' }}>
            Fetching the latest rejected requests from the database.
          </p>
        </div>
      ) : loadError && allRejectedList.length === 0 ? (
        <div className="glass-card aq-empty-state">
          <AlertTriangle size={28} color="var(--status-danger-text)" />
          <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--status-danger-text)', margin: 0 }}>
            Unable to Load Rejected Requests
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '420px' }}>
            {loadError}
          </p>
          <button type="button" onClick={handleRefresh} className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      ) : visibleOrders.length === 0 ? (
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
            {activeRejectedCount === 0 && selectedStatus === 'rejected'
              ? 'No Rejected Requests Awaiting Correction'
              : 'No Matching Rejected Requests'}
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '420px' }}>
            {activeRejectedCount === 0 && selectedStatus === 'rejected'
              ? 'All rejected transactions have been corrected and resubmitted for approval.'
              : 'Try adjusting your search query, request type, or status filter.'}
          </p>
        </div>
      ) : (
        <div className="aq-list">
          {visibleOrders.map((rej) => {
            const modStyle = getTypeBadgeStyle(rej.requestType, rej.module);
            const ModIcon = modStyle.Icon;
            const data = rej.orderData || {};
            const party =
              data.vendorName ||
              data.customerName ||
              data.supplierName ||
              data.originalData?.supplier ||
              data.proposedData?.supplier ||
              '';
            const amount = parseFloat(data.totalAmount || 0);
            const itemName =
              data.proposedData?.name ||
              data.originalData?.name ||
              data.name ||
              rej.title ||
              '';

            const isResubmitted = rej.status === 'resubmitted';

            return (
              <div
                key={rej.rejectedId}
                className="aq-card"
                style={{
                  borderLeft: isResubmitted
                    ? '4px solid var(--accent-primary)'
                    : '4px solid var(--status-danger-text)',
                }}
              >
                <div className="aq-card-top">
                  <div className="aq-card-identity">
                    <div className="aq-badges-row">
                      {/* Request Type Badge */}
                      <span
                        className="badge"
                        style={{
                          backgroundColor: modStyle.bg,
                          color: modStyle.color,
                          border: `1px solid ${modStyle.border}`,
                          fontSize: '0.72rem',
                          fontWeight: '800',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                        }}
                      >
                        <ModIcon size={12} />
                        <span>{getTypeLabel(rej.requestType, rej.module)}</span>
                      </span>

                      {/* Status Badge */}
                      {isResubmitted ? (
                        <span className="badge badge-warning" style={{ fontSize: '0.7rem', fontWeight: '800' }}>
                          Resubmitted • Rev #{rej.revisionNumber || 1}
                        </span>
                      ) : (
                        <span className="badge badge-danger" style={{ fontSize: '0.7rem', fontWeight: '800' }}>
                          Rejected • Rev #{rej.revisionNumber || 1}
                        </span>
                      )}

                      {/* Request ID Badge */}
                      <span
                        className="badge badge-neutral"
                        style={{ fontSize: '0.7rem', fontFamily: 'monospace' }}
                        title="Original Request ID"
                      >
                        ID: {rej.originalRequestId || rej.rejectedId}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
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
                        {itemName}
                      </span>
                    </div>
                  </div>

                  {amount > 0 && (
                    <div style={{ fontSize: '1.05rem', fontWeight: '900', color: 'var(--accent-primary)', fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(amount)}
                    </div>
                  )}
                </div>

                {/* Admin Rejection Remarks Box (shown directly in the list) */}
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
                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Request Type</span>
                    <span className="aq-meta-value" style={{ fontWeight: '700' }}>
                      {getTypeLabel(rej.requestType, rej.module)}
                    </span>
                  </div>
                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Requested By</span>
                    <span className="aq-meta-value">
                      {rej.requestedBy?.name || 'Staff'} ({rej.requestedBy?.role || 'User'})
                    </span>
                  </div>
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
                  {party && (
                    <div className="aq-meta-item">
                      <span className="aq-meta-label">Party / Mill</span>
                      <span className="aq-meta-value">{party}</span>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="aq-card-footer">
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Status: {isResubmitted ? 'Resubmitted for Admin Approval' : 'Awaiting correction & resubmission'}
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

                    {!isResubmitted && (
                      rej.requestType === 'INVENTORY_EDIT' ? (
                        <button
                          type="button"
                          onClick={() => setEditingOrder(rej)}
                          className="btn btn-warning"
                          style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.4rem' }}
                        >
                          <Edit3 size={15} />
                          <span>Correct &amp; Resubmit</span>
                        </button>
                      ) : rej.requestType === 'INVENTORY_DELETE' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteReviewOrder(rej);
                            setDeleteResubmitNotes('');
                          }}
                          className="btn btn-warning"
                          style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.4rem' }}
                        >
                          <RotateCcw size={15} />
                          <span>Review &amp; Resubmit</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setEditingOrder(rej)}
                          className="btn btn-warning"
                          style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', fontWeight: '800', gap: '0.4rem' }}
                        >
                          <Edit3 size={15} />
                          <span>Edit &amp; Resubmit</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Resubmitted Requests Currently in Approval Queue */}
      {resubmittedOrdersFromQueue.length > 0 && (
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
                🔄 Resubmitted Requests Awaiting Admin Approval ({resubmittedOrdersFromQueue.length})
              </h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {isAdmin
                  ? 'Click Show Details to inspect the corrected transaction, compare changes, and Approve or Reject.'
                  : 'Resubmitted requests currently awaiting Admin review in the central queue.'}
              </span>
            </div>
            <span className="badge badge-warning" style={{ fontSize: '0.72rem' }}>
              <Clock size={12} />
              <span>{resubmittedOrdersFromQueue.length} In Queue</span>
            </span>
          </div>

          <div className="aq-list">
            {resubmittedOrdersFromQueue.map((req) => (
              <div key={req.requestId} className="aq-card" style={{ borderLeft: '4px solid var(--accent-primary)' }}>
                <div className="aq-card-top">
                  <div className="aq-card-identity">
                    <div className="aq-badges-row">
                      <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
                        {getTypeLabel(req.requestType, req.module)}
                      </span>
                      <span className="badge badge-warning" style={{ fontSize: '0.7rem', fontWeight: '800' }}>
                        RESUBMITTED • REV #{req.revisionNumber || 1}
                      </span>
                      <span className="badge badge-neutral" style={{ fontSize: '0.7rem', fontFamily: 'monospace' }}>
                        ID: {req.requestId}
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

      {/* Module-Specific Edit & Resubmit Modals */}
      {editingOrder && (() => {
        const closeEditor = () => setEditingOrder(null);
        const type = String(editingOrder.requestType || '').toUpperCase();

        if (type === 'INVENTORY_EDIT') {
          const editProd = editingOrder.orderData?.proposedData || editingOrder.orderData?.originalData || editingOrder.orderData || {};
          return (
            <ProductModal
              isOpen
              onClose={closeEditor}
              rejectedOrder={editingOrder}
              product={editProd}
            />
          );
        }
        if (type === 'ORDER' || (!type && editingOrder.module === 'Sales / Orders')) {
          return <CreateOrderModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
        }
        if (type === 'PURCHASE_ORDER' || (!type && editingOrder.module === 'Purchase Orders')) {
          return <CreatePurchaseOrderModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
        }
        if (type === 'INVENTORY_INWARD') {
          return <ReceiveStockModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
        }
        if (!type && editingOrder.module === 'Inventory') {
          return <ReceiveStockModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
        }
        return <EditRejectedOrderModal isOpen onClose={closeEditor} rejectedOrder={editingOrder} />;
      })()}

      {/* Dedicated Deletion Review & Resubmit Modal for INVENTORY_DELETE */}
      {deleteReviewOrder && (
        <Modal
          isOpen={Boolean(deleteReviewOrder)}
          onClose={() => setDeleteReviewOrder(null)}
          title={`Review Rejected Inventory Deletion — ${deleteReviewOrder.referenceId}`}
          maxWidth="640px"
          footer={
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', width: '100%' }}>
              <button
                type="button"
                onClick={() => setDeleteReviewOrder(null)}
                className="btn btn-secondary"
                disabled={isSubmittingDeleteResubmit}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResubmitDeletion}
                disabled={isSubmittingDeleteResubmit}
                className="btn btn-danger"
                style={{ fontWeight: '800', gap: '0.4rem' }}
              >
                <RotateCcw size={15} />
                <span>{isSubmittingDeleteResubmit ? 'Resubmitting...' : 'Resubmit Deletion Request'}</span>
              </button>
            </div>
          }
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Admin Rejection Remarks */}
            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--status-danger-bg)',
                border: '1px solid var(--status-danger-border)',
                color: 'var(--status-danger-text)',
                fontSize: '0.84rem',
              }}
            >
              <div style={{ fontWeight: 800, marginBottom: '0.2rem' }}>
                Admin Rejection Remarks (Revision #{deleteReviewOrder.revisionNumber || 1}):
              </div>
              <div style={{ fontStyle: 'italic' }}>
                "{deleteReviewOrder.rejectionRemarks || 'Deletion request was not approved.'}"
              </div>
            </div>

            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'rgba(59, 130, 246, 0.1)',
                border: '1px solid rgba(59, 130, 246, 0.3)',
                color: 'var(--accent-text)',
                fontSize: '0.82rem',
              }}
            >
              ℹ️ <strong>Inventory Safe:</strong> The item remains safely in active inventory and has not been deleted. Resubmitting will return the deletion request to the Admin Approval Queue for reconsideration.
            </div>

            {/* Item Snapshot */}
            <div style={{ padding: '0.9rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)', backgroundColor: 'var(--bg-secondary)' }}>
              <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Item Pending Deletion
              </h4>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem', fontSize: '0.8rem' }}>
                <div><strong>Name:</strong> {deleteReviewOrder.orderData?.originalData?.name || deleteReviewOrder.title}</div>
                <div><strong>SKU:</strong> {deleteReviewOrder.referenceId}</div>
                <div><strong>Stock Qty:</strong> {deleteReviewOrder.orderData?.originalData?.quantity || 0} MT</div>
                <div><strong>Location:</strong> {deleteReviewOrder.orderData?.originalData?.location || 'Warehouse'}</div>
                <div><strong>Grade:</strong> {deleteReviewOrder.orderData?.originalData?.grade || '—'}</div>
                <div><strong>Mill:</strong> {deleteReviewOrder.orderData?.originalData?.supplier || '—'}</div>
              </div>
            </div>

            {/* Optional Resubmission Justification */}
            <div className="input-group">
              <label className="input-label" style={{ fontWeight: 700 }}>
                Additional Justification for Deletion (Optional)
              </label>
              <textarea
                rows={3}
                value={deleteResubmitNotes}
                onChange={(e) => setDeleteResubmitNotes(e.target.value)}
                placeholder="Provide additional justification or context why this item should still be deleted..."
                className="textarea-field"
              />
            </div>
          </div>
        </Modal>
      )}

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

export default RejectedOrdersView;
