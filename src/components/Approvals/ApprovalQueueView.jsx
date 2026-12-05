import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  RefreshCw,
  ShoppingBag,
  FileCheck,
  Package,
  Scissors,
  ShieldCheck,
  Inbox,
  ArrowUpDown,
  User,
  Calendar,
  FileText,
  Eye,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { OrderDetailsModal } from './OrderDetailsModal';
import './ApprovalQueueView.css';

const MODULE_OPTIONS = [
  { id: 'ALL', label: 'All Modules' },
  { id: 'Sales / Orders', label: 'Sales / Orders' },
  { id: 'Purchase Orders', label: 'Purchase Orders' },
  { id: 'Inventory', label: 'Inventory' },
  { id: 'Production Planning', label: 'Production Planning' },
];

const resolveModuleName = (req) => {
  if (req.module && req.module !== 'Other') return req.module;
  switch (req.requestType) {
    case 'ORDER':
      return 'Sales / Orders';
    case 'PURCHASE_ORDER':
      return 'Purchase Orders';
    case 'INVENTORY_INWARD':
    case 'INVENTORY_EDIT':
    case 'INVENTORY_DELETE':
      return 'Inventory';
    case 'PRODUCTION_PLAN':
      return 'Production Planning';
    default:
      return 'Other';
  }
};

const getRequestTypeLabel = (req) => {
  switch (req.requestType) {
    case 'ORDER':
      return 'Sale Order Creation';
    case 'PURCHASE_ORDER':
      return 'Purchase Order Creation';
    case 'INVENTORY_INWARD':
      return req.requestData?.mode === 'PO_LINKED' ? 'PO Inward Stock' : 'Direct Inward Stock';
    case 'INVENTORY_EDIT':
      return 'Inventory Edit';
    case 'INVENTORY_DELETE':
      return 'Inventory Deletion';
    case 'PRODUCTION_PLAN':
      return 'Production Plan';
    default:
      return req.requestType || 'Approval Request';
  }
};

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
        Icon: FileText,
      };
  }
};

export const ApprovalQueueView = () => {
  const {
    approvalQueue = [],
    fetchApprovalQueue,
    fetchDbData,
    approveApprovalRequest,
    rejectApprovalRequest,
  } = useDb();
  const { isAdmin, isAuthenticated } = useAuth();
  const { confirm, prompt } = useDialog();

  const [selectedModule, setSelectedModule] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOrder, setSortOrder] = useState('newest');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [processingId, setProcessingId] = useState(null);
  const [selectedDetailReq, setSelectedDetailReq] = useState(null);

  const loadQueue = useCallback(async () => {
    if (!isAuthenticated || !isAdmin) return;
    setIsLoading(true);
    setLoadError('');
    try {
      await fetchApprovalQueue();
    } catch (err) {
      setLoadError(err?.message || 'Failed to load approval queue from server.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, isAdmin, fetchApprovalQueue]);

  useEffect(() => {
    if (isAuthenticated && isAdmin) {
      loadQueue();
    }
  }, [isAuthenticated, isAdmin, loadQueue]);

  const pendingRequests = useMemo(() => {
    return (approvalQueue || [])
      .filter((req) => req.status === 'pending' || req.status === 'PENDING_ADMIN_APPROVAL' || !req.status)
      .map((req) => ({
        ...req,
        resolvedModule: resolveModuleName(req),
        requestTypeLabel: getRequestTypeLabel(req),
      }));
  }, [approvalQueue]);

  // Count per module
  const moduleCounts = useMemo(() => {
    const counts = {
      ALL: pendingRequests.length,
      'Sales / Orders': 0,
      'Purchase Orders': 0,
      Inventory: 0,
      'Production Planning': 0,
    };
    pendingRequests.forEach((req) => {
      if (counts[req.resolvedModule] !== undefined) {
        counts[req.resolvedModule]++;
      }
    });
    return counts;
  }, [pendingRequests]);

  // Filtered and sorted list
  const visibleRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return pendingRequests
      .filter((req) => {
        if (selectedModule !== 'ALL' && req.resolvedModule !== selectedModule) {
          return false;
        }
        if (!q) return true;

        const refMatch = String(req.referenceId || '').toLowerCase().includes(q);
        const idMatch = String(req.requestId || '').toLowerCase().includes(q);
        const titleMatch = String(req.title || '').toLowerCase().includes(q);
        const descMatch = String(req.description || '').toLowerCase().includes(q);
        const requesterMatch = String(req.requestedBy?.name || '').toLowerCase().includes(q);
        const roleMatch = String(req.requestedBy?.role || '').toLowerCase().includes(q);
        const customerVendorMatch = String(
          req.requestData?.customerName ||
            req.requestData?.vendorName ||
            req.requestData?.supplierName ||
            ''
        )
          .toLowerCase()
          .includes(q);

        return (
          refMatch ||
          idMatch ||
          titleMatch ||
          descMatch ||
          requesterMatch ||
          roleMatch ||
          customerVendorMatch
        );
      })
      .sort((a, b) => {
        const timeA = new Date(a.requestedAt || a.createdAt || 0).getTime();
        const timeB = new Date(b.requestedAt || b.createdAt || 0).getTime();
        return sortOrder === 'newest' ? timeB - timeA : timeA - timeB;
      });
  }, [pendingRequests, selectedModule, searchTerm, sortOrder]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    setLoadError('');
    try {
      await fetchApprovalQueue();
      await fetchDbData();
    } catch (err) {
      setLoadError(err?.message || 'Failed to refresh approval queue.');
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleApprove = async (req) => {
    if (!isAdmin || processingId) return;
    const data = req.requestData || {};
    const details = [
      { label: 'Request ID', value: req.requestId, highlight: true },
      { label: 'Originating Module', value: req.resolvedModule, bold: true },
      { label: 'Reference No', value: req.referenceId || 'N/A' },
      { label: 'Request Type', value: req.requestTypeLabel },
      {
        label: 'Requested By',
        value: req.requestedBy?.name
          ? `${req.requestedBy.name} (${req.requestedBy.role || 'User'})`
          : 'Staff',
      },
    ];

    if (data.customerName) {
      details.push({ label: 'Customer', value: data.customerName });
    }
    if (data.vendorName || data.supplierName) {
      details.push({ label: 'Vendor / Supplier', value: data.vendorName || data.supplierName });
    }
    if (data.summaryWeightMT) {
      details.push({
        label: 'Weight',
        value: `${parseFloat(data.summaryWeightMT).toFixed(3)} MT`,
        color: 'var(--status-success-text)',
      });
    }
    if (data.totalAmount) {
      details.push({
        label: 'Total Value',
        value: formatCurrency(parseFloat(data.totalAmount)),
        color: 'var(--accent-text)',
      });
    }

    const ok = await confirm({
      title: `Approve ${req.resolvedModule} Request`,
      message: `Review the details below before approving and applying changes to the ${req.resolvedModule} module:`,
      details,
      confirmText: 'Approve & Apply Changes',
      variant: 'success',
    });

    if (!ok) return;

    setProcessingId(req.requestId);
    try {
      await approveApprovalRequest(req.requestId, `Approved via Centralized Queue`);
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (req) => {
    if (!isAdmin || processingId) return;

    const reason = await prompt({
      title: `Reject ${req.resolvedModule} Request`,
      message: `Specify the reason for rejecting ${req.referenceId || req.requestId}:`,
      details: [
        { label: 'Request ID', value: req.requestId, highlight: true },
        { label: 'Module', value: req.resolvedModule },
        { label: 'Reference', value: req.referenceId || 'N/A' },
      ],
      defaultValue: '',
      placeholder: 'Explain what needs to be corrected (required)...',
      confirmText: 'Reject Request',
      variant: 'danger',
    });

    if (!reason || !String(reason).trim()) return;

    setProcessingId(req.requestId);
    try {
      await rejectApprovalRequest(req.requestId, String(reason).trim());
    } finally {
      setProcessingId(null);
    }
  };

  const formatDateTime = (iso) => {
    if (!iso) return 'Just now';
    try {
      const d = new Date(iso);
      return `${formatDate(iso)} • ${d.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })}`;
    } catch {
      return formatDate(iso);
    }
  };

  return (
    <div className="aq-root">
      {/* Header */}
      <div className="aq-header">
        <div className="aq-header-left">
          <div className="aq-header-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
                Centralized Approval Queue
              </h2>
              <span
                className={`badge ${pendingRequests.length > 0 ? 'badge-warning' : 'badge-success'}`}
                style={{ fontSize: '0.74rem', fontWeight: '800' }}
              >
                {pendingRequests.length} Pending
              </span>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
              {isAdmin
                ? 'Single unified queue for all pending Sales Orders, Purchase Orders, Inventory Inwards & Production Plans.'
                : 'Track all requests you submitted across modules awaiting Administrator review.'}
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
            <span>{isRefreshing ? 'Refreshing...' : 'Refresh Queue'}</span>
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
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.8rem',
                fontWeight: '800',
                gap: '0.4rem',
              }}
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

      {/* Search & Sort Toolbar */}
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
            placeholder="Search by order no, PO no, coil no, customer, vendor, or requester..."
            className="input-field"
            style={{ paddingLeft: '2.4rem' }}
          />
        </div>

        <div className="aq-sort-wrap">
          <ArrowUpDown size={15} color="var(--text-muted)" />
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            className="select-field"
            style={{ width: 'auto', minWidth: '175px' }}
          >
            <option value="newest">Sort: Newest First</option>
            <option value="oldest">Sort: Oldest First</option>
          </select>
        </div>
      </div>

      {/* Approval Requests List */}
      {isLoading && pendingRequests.length === 0 ? (
        <div className="glass-card aq-empty-state">
          <Loader2 size={28} className="spin" color="var(--accent-primary)" />
          <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
            Loading Approval Queue...
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '420px' }}>
            Fetching pending requests from the database.
          </p>
        </div>
      ) : loadError && pendingRequests.length === 0 ? (
        <div className="glass-card aq-empty-state">
          <AlertTriangle size={28} color="var(--status-danger-text)" />
          <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--status-danger-text)', margin: 0 }}>
            Unable to Load Approval Queue
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '420px' }}>
            {loadError}
          </p>
          <button type="button" onClick={handleRefresh} className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
            <RefreshCw size={14} /> Retry
          </button>
        </div>
      ) : visibleRequests.length === 0 ? (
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
              color: 'var(--text-muted)',
            }}
          >
            <Inbox size={26} />
          </div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
            {pendingRequests.length === 0
              ? 'All Caught Up — No Pending Approvals'
              : 'No Matching Approval Requests'}
          </h3>
          <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', maxWidth: '420px' }}>
            {pendingRequests.length === 0
              ? 'There are currently no pending orders, purchase orders, inward shipments, or production plans awaiting decision.'
              : 'Try clearing your search query or switching the module filter above.'}
          </p>
          {(selectedModule !== 'ALL' || searchTerm) && (
            <button
              type="button"
              onClick={() => {
                setSelectedModule('ALL');
                setSearchTerm('');
              }}
              className="btn btn-outline"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem' }}
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
        <div className="aq-list">
          {visibleRequests.map((req) => {
            const modStyle = getModuleBadgeStyle(req.resolvedModule);
            const ModIcon = modStyle.Icon;
            const data = req.requestData || {};
            const isBusy = processingId === req.requestId;

            const partyName =
              data.customerName || data.vendorName || data.supplierName || data.linkedCustomerName || '';
            const weightVal =
              data.summaryWeightMT ||
              data.totalMT ||
              data.usedCoilWeight ||
              (Array.isArray(data.items)
                ? data.items.reduce(
                    (s, i) => s + (parseFloat(i.quantityMT || i.quantity || 0) || 0),
                    0
                  )
                : 0);
            const amountVal = parseFloat(data.totalAmount || 0);

            return (
              <div key={req.requestId} className="aq-card">
                <div className="aq-card-top">
                  <div className="aq-card-identity">
                    <div className="aq-badges-row">
                      {/* Originating Module Badge */}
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
                        <span>{req.resolvedModule}</span>
                      </span>

                      {/* Request Type */}
                      <span className="badge badge-secondary" style={{ fontSize: '0.7rem' }}>
                        {req.requestTypeLabel}
                      </span>

                      {/* Pending Status */}
                      <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
                        <Clock size={11} />
                        <span>Pending</span>
                      </span>

                      {/* Resubmission Badge */}
                      {req.isResubmission && (
                        <span
                          className="badge"
                          style={{
                            backgroundColor: 'rgba(229, 139, 42, 0.22)',
                            color: '#F5B95C',
                            border: '1px solid var(--accent-primary)',
                            fontSize: '0.7rem',
                            fontWeight: '900',
                          }}
                        >
                          RESUBMITTED • REV #{req.revisionNumber || 1}
                        </span>
                      )}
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
                        {req.referenceId || req.requestId}
                      </strong>
                      <span style={{ fontSize: '0.92rem', fontWeight: '700', color: 'var(--text-primary)' }}>
                        {req.title}
                      </span>
                    </div>

                    {req.description && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {req.description}
                      </div>
                    )}
                  </div>

                  {/* Quick Highlight Metric (Amount or Weight) */}
                  {(amountVal > 0 || weightVal > 0) && (
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      {amountVal > 0 && (
                        <div style={{ fontSize: '1.08rem', fontWeight: '900', color: 'var(--accent-primary)', fontVariantNumeric: 'tabular-nums' }}>
                          {formatCurrency(amountVal)}
                        </div>
                      )}
                      {weightVal > 0 && (
                        <div style={{ fontSize: '0.82rem', fontWeight: '800', color: 'var(--status-success-text)', fontVariantNumeric: 'tabular-nums' }}>
                          {parseFloat(weightVal).toFixed(3)} MT
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Resubmission Comparison Banner */}
                {req.isResubmission && (
                  <div
                    style={{
                      padding: '0.75rem 0.95rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: 'var(--cta-bg)',
                      border: '1px solid var(--cta-border)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                      fontSize: '0.78rem',
                    }}
                  >
                    <div style={{ fontWeight: '800', color: 'var(--cta-text)' }}>
                      🔄 Resubmitted Order (Revision #{req.revisionNumber || 1}) — Previous Rejection Remarks:{' '}
                      <span style={{ color: 'var(--text-primary)', fontWeight: '700' }}>
                        "{req.previousRejectionRemarks || 'See history'}"
                      </span>
                    </div>
                    {req.previousOrderData && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: '0.5rem', marginTop: '0.15rem' }}>
                        <div style={{ padding: '0.45rem 0.65rem', backgroundColor: 'var(--bg-input)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                          <span style={{ fontSize: '0.68rem', color: 'var(--status-danger-text)', fontWeight: '800', display: 'block' }}>PREVIOUS (REJECTED)</span>
                          <span style={{ color: 'var(--text-secondary)' }}>
                            {req.previousOrderData.totalAmount ? `Value: ${formatCurrency(req.previousOrderData.totalAmount)} • ` : ''}
                            Wt: {(
                              req.previousOrderData.summaryWeightMT ||
                              req.previousOrderData.totalMT ||
                              (Array.isArray(req.previousOrderData.items)
                                ? req.previousOrderData.items.reduce((s, i) => s + (parseFloat(i.quantityMT || i.quantity || 0) || 0), 0)
                                : 0)
                            ).toFixed(3)} MT
                          </span>
                        </div>
                        <div style={{ padding: '0.45rem 0.65rem', backgroundColor: 'var(--bg-input)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--status-success-border)' }}>
                          <span style={{ fontSize: '0.68rem', color: 'var(--status-success-text)', fontWeight: '800', display: 'block' }}>CORRECTED (RESUBMITTED)</span>
                          <span style={{ color: 'var(--text-primary)', fontWeight: '700' }}>
                            {amountVal > 0 ? `Value: ${formatCurrency(amountVal)} • ` : ''}
                            Wt: {parseFloat(weightVal || 0).toFixed(3)} MT
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Metadata Grid */}
                <div className="aq-card-meta-grid">
                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Request ID</span>
                    <span className="aq-meta-value" style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>
                      {req.requestId}
                    </span>
                  </div>

                  {partyName && (
                    <div className="aq-meta-item">
                      <span className="aq-meta-label">
                        {req.resolvedModule === 'Sales / Orders' ? 'Customer' : 'Vendor / Supplier'}
                      </span>
                      <span className="aq-meta-value">{partyName}</span>
                    </div>
                  )}

                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Requested By</span>
                    <span className="aq-meta-value" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <User size={13} color="var(--text-muted)" />
                      <span>
                        {req.requestedBy?.name || 'Staff'} ({req.requestedBy?.role || 'User'})
                      </span>
                    </span>
                  </div>

                  <div className="aq-meta-item">
                    <span className="aq-meta-label">Requested At</span>
                    <span className="aq-meta-value" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Calendar size={13} color="var(--text-muted)" />
                      <span>{formatDateTime(req.requestedAt)}</span>
                    </span>
                  </div>
                </div>

                {/* Footer Actions */}
                <div className="aq-card-footer">
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {req.notes ? `Notes: ${req.notes}` : `Module: ${req.resolvedModule}`}
                  </span>

                  <div className="aq-actions">
                    <button
                      type="button"
                      onClick={() => setSelectedDetailReq(req)}
                      className="btn btn-secondary"
                      style={{
                        padding: '0.45rem 0.9rem',
                        fontSize: '0.8rem',
                        fontWeight: '700',
                        gap: '0.35rem',
                      }}
                    >
                      <Eye size={15} />
                      <span>Show Details</span>
                    </button>

                    {isAdmin ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReject(req)}
                          className="btn btn-outline"
                          style={{
                            padding: '0.45rem 0.9rem',
                            fontSize: '0.8rem',
                            fontWeight: '700',
                            color: 'var(--status-danger-text)',
                            borderColor: 'var(--status-danger-border)',
                          }}
                        >
                          <XCircle size={15} />
                          <span>Reject</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleApprove(req)}
                          className="btn btn-success"
                          style={{
                            padding: '0.45rem 1rem',
                            fontSize: '0.8rem',
                            fontWeight: '800',
                          }}
                        >
                          <CheckCircle2 size={15} />
                          <span>{isBusy ? 'Processing...' : 'Approve'}</span>
                        </button>
                      </>
                    ) : (
                      <span
                        className="badge badge-warning"
                        style={{ padding: '0.4rem 0.75rem', fontSize: '0.75rem' }}
                      >
                        <Clock size={13} />
                        <span>Awaiting Admin Approval</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full Order Details Modal */}
      <OrderDetailsModal
        isOpen={Boolean(selectedDetailReq)}
        onClose={() => setSelectedDetailReq(null)}
        requestId={selectedDetailReq?.requestId}
        referenceId={selectedDetailReq?.referenceId}
      />
    </div>
  );
};
