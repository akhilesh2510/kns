import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../UI/Modal';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { useDialog } from '../../context/DialogContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  Package,
  Clock,
  History,
  ArrowRight,
  Info,
  Loader2,
  ShieldCheck,
  Trash2,
  Edit3,
  Scissors,
  Layers,
} from 'lucide-react';
import './OrderDetailsModal.css';

const formatDateTime = (val) => {
  if (!val) return 'N/A';
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return `${formatDate(val)} • ${d.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
  } catch {
    return String(val);
  }
};

export const OrderDetailsModal = ({
  isOpen,
  onClose,
  requestId = null,
  rejectedId = null,
  referenceId = null,
}) => {
  const {
    fetchApprovalOrderDetail,
    approveApprovalRequest,
    rejectApprovalRequest,
    showToast,
  } = useDb();
  const { isAdmin } = useAuth();
  const { confirm, prompt } = useDialog();

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [detailData, setDetailData] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    let active = true;
    if (!isOpen || (!requestId && !rejectedId && !referenceId)) {
      setDetailData(null);
      setErrorMsg('');
      return;
    }

    const loadDetail = async () => {
      setLoading(true);
      setErrorMsg('');
      setShowHistory(false);
      const res = await fetchApprovalOrderDetail({ requestId, rejectedId, referenceId });
      if (!active) return;
      if (res.success) {
        setDetailData(res);
      } else {
        setErrorMsg(res.message || 'Unable to load order details from database.');
      }
      setLoading(false);
    };

    loadDetail();
    return () => {
      active = false;
    };
  }, [isOpen, requestId, rejectedId, referenceId, fetchApprovalOrderDetail]);

  const queueItem = detailData?.queueItem || null;
  const liveOrder = detailData?.liveOrder || {};
  const canApproveOrReject = Boolean(isAdmin && detailData?.canApproveOrReject);
  const prevData = queueItem?.previousOrderData || null;

  // Compute human-readable field & item diffs between previous rejected version and latest resubmitted version
  const fieldDiffs = useMemo(() => {
    if (!prevData || !liveOrder) return [];
    const diffs = [];

    const checkField = (label, oldVal, newVal, formatter = (v) => String(v ?? '—')) => {
      const a = oldVal === undefined || oldVal === null ? '' : String(oldVal);
      const b = newVal === undefined || newVal === null ? '' : String(newVal);
      if (a !== b) {
        diffs.push({ label, before: formatter(oldVal), after: formatter(newVal) });
      }
    };

    checkField('Vendor / Supplier', prevData.vendorName || prevData.supplierName, liveOrder.vendorName || liveOrder.supplierName);
    checkField('Customer Name', prevData.customerName, liveOrder.customerName);
    checkField('Delivery Location', prevData.deliveryLocation, liveOrder.deliveryLocation);
    checkField('Payment Terms', prevData.paymentTerms, liveOrder.paymentTerms);
    checkField('Credit Period (Days)', prevData.creditPeriodDays, liveOrder.creditPeriodDays);
    checkField('Remarks', prevData.remarks || prevData.notes, liveOrder.remarks || liveOrder.notes);
    checkField('Total Amount', prevData.totalAmount, liveOrder.totalAmount, (v) => formatCurrency(parseFloat(v || 0)));

    if (prevData.summaryWeightMT !== undefined || liveOrder.summaryWeightMT !== undefined) {
      checkField('Inward Weight (MT)', prevData.summaryWeightMT, liveOrder.summaryWeightMT, (v) => `${parseFloat(v || 0).toFixed(3)} MT`);
    }

    const oldItems = Array.isArray(prevData.items) ? prevData.items : [];
    const newItems = Array.isArray(liveOrder.items) ? liveOrder.items : [];
    const maxLen = Math.max(oldItems.length, newItems.length);
    for (let i = 0; i < maxLen; i++) {
      const oi = oldItems[i] || {};
      const ni = newItems[i] || {};
      const oldQty = parseFloat(oi.quantityMT ?? oi.quantity ?? 0);
      const newQty = parseFloat(ni.quantityMT ?? ni.quantity ?? 0);
      if (oldQty !== newQty) {
        diffs.push({
          label: `Item #${i + 1} Quantity (${ni.grade || oi.grade || 'Material'})`,
          before: `${oldQty.toFixed(3)} MT`,
          after: `${newQty.toFixed(3)} MT`,
        });
      }
      const oldRate = parseFloat(oi.ratePerMT ?? oi.basicRate ?? oi.unitPrice ?? 0);
      const newRate = parseFloat(ni.ratePerMT ?? ni.basicRate ?? ni.unitPrice ?? 0);
      if (oldRate !== newRate) {
        diffs.push({
          label: `Item #${i + 1} Rate/MT`,
          before: formatCurrency(oldRate),
          after: formatCurrency(newRate),
        });
      }
      if (String(oi.grade || '') !== String(ni.grade || '')) {
        diffs.push({
          label: `Item #${i + 1} Grade`,
          before: oi.grade || '—',
          after: ni.grade || '—',
        });
      }
    }

    return diffs;
  }, [prevData, liveOrder]);

  const reqType = queueItem?.requestType || '';

  const inventoryEditDiffs = useMemo(() => {
    if (reqType !== 'INVENTORY_EDIT') return [];
    const orig = queueItem?.requestData?.originalData || queueItem?.orderData?.originalData || liveOrder || {};
    const prop = queueItem?.requestData?.proposedData || queueItem?.orderData?.proposedData || queueItem?.requestData || queueItem?.orderData || {};
    const fields = [
      { key: 'name', label: 'Item Name' },
      { key: 'category', label: 'Category' },
      { key: 'coilNo', label: 'Coil / Batch No' },
      { key: 'sku', label: 'SKU' },
      { key: 'size', label: 'Size / Dimensions' },
      { key: 'grade', label: 'Grade' },
      { key: 'quantity', label: 'Quantity / Weight', fmt: (v) => `${parseFloat(v || 0).toFixed(3)} MT` },
      { key: 'minThreshold', label: 'Min Alert Threshold', fmt: (v) => `${v ?? 0} MT` },
      { key: 'unitPrice', label: 'Unit Price / Selling Rate', fmt: (v) => formatCurrency(v || 0) },
      { key: 'costPrice', label: 'Cost Price / Purchase Rate', fmt: (v) => formatCurrency(v || 0) },
      { key: 'supplier', label: 'Supplier / Mill' },
      { key: 'location', label: 'Storage Location' },
      { key: 'description', label: 'Description / Notes' },
    ];
    return fields.map((f) => {
      const oldVal = orig[f.key];
      const newVal = prop[f.key];
      const isChanged = String(oldVal ?? '').trim() !== String(newVal ?? '').trim();
      return {
        label: f.label,
        before: f.fmt ? f.fmt(oldVal) : String(oldVal ?? '—'),
        after: f.fmt ? f.fmt(newVal) : String(newVal ?? '—'),
        isChanged,
      };
    });
  }, [reqType, queueItem]);

  const handleApproveFromDetail = async () => {
    if (!canApproveOrReject || !queueItem || isSubmitting) return;

    const actionName =
      reqType === 'INVENTORY_DELETE'
        ? 'Inventory Deletion'
        : reqType === 'INVENTORY_EDIT'
        ? 'Inventory Modification'
        : `${queueItem.module || ''} Order`;

    const ok = await confirm({
      title: `Approve ${actionName}`,
      message:
        reqType === 'INVENTORY_DELETE'
          ? `Confirm permanent deletion of ${queueItem.referenceId}? This will remove the item from inventory and MongoDB.`
          : `Confirm approval for ${queueItem.referenceId}? This will apply all changes to the ${queueItem.module} module and remove the request from the active Approval Queue.`,
      details: [
        { label: 'Reference / Item', value: queueItem.referenceId, highlight: true },
        { label: 'Action / Type', value: reqType },
        { label: 'Module', value: queueItem.module },
        { label: 'Revision', value: `Rev #${queueItem.revisionNumber || 0}` },
        ...(liveOrder.totalAmount
          ? [{ label: 'Grand Total', value: formatCurrency(liveOrder.totalAmount), color: 'var(--accent-text)' }]
          : []),
      ],
      confirmText: reqType === 'INVENTORY_DELETE' ? 'Approve & Delete' : reqType === 'PRODUCTION_PLAN' ? 'Approve Production Plan' : 'Approve Order',
      variant: reqType === 'INVENTORY_DELETE' ? 'danger' : 'success',
    });

    if (!ok) return;

    setIsSubmitting(true);
    try {
      const res = await approveApprovalRequest(queueItem.requestId, 'Approved by Admin via Show Details view');
      if (res && res.success) {
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRejectFromDetail = async () => {
    if (!canApproveOrReject || !queueItem || isSubmitting) return;

    const reason = await prompt({
      title: `Reject ${queueItem.module || ''} Request`,
      message: `Enter mandatory rejection remarks for ${queueItem.referenceId}:`,
      details: [
        { label: 'Reference / Item', value: queueItem.referenceId, highlight: true },
        { label: 'Action / Type', value: reqType },
        { label: 'Module', value: queueItem.module },
        { label: 'Current Revision', value: `Rev #${queueItem.revisionNumber || 0}` },
      ],
      defaultValue: '',
      placeholder: 'Explain what needs to be corrected (required)...',
      confirmText: 'Reject Request',
      variant: 'danger',
    });

    if (reason === null) return;
    if (!String(reason).trim()) {
      showToast({
        type: 'error',
        title: 'Rejection Remarks Required',
        message: 'Please enter rejection remarks explaining why the order is being rejected.',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await rejectApprovalRequest(queueItem.requestId, String(reason).trim());
      if (res && res.success) {
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const origItem = queueItem?.requestData?.originalData || queueItem?.orderData?.originalData || liveOrder || {};
  const propItem = queueItem?.requestData?.proposedData || queueItem?.orderData?.proposedData || queueItem?.requestData || queueItem?.orderData || {};
  const items = Array.isArray(liveOrder.items) ? liveOrder.items : [];
  const historyList = Array.isArray(queueItem?.revisionHistory)
    ? queueItem.revisionHistory
    : Array.isArray(liveOrder.revisionHistory)
    ? liveOrder.revisionHistory
    : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        queueItem
          ? `Order Details — ${queueItem.referenceId} (${queueItem.module})`
          : 'Order Details'
      }
      maxWidth="920px"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-secondary" disabled={isSubmitting}>
            Close
          </button>

          {canApproveOrReject ? (
            <>
              <button
                type="button"
                onClick={handleRejectFromDetail}
                disabled={isSubmitting || loading}
                className="btn btn-danger"
                style={{ gap: '0.4rem', fontWeight: '800' }}
              >
                <XCircle size={16} />
                <span>Reject Order</span>
              </button>
              <button
                type="button"
                onClick={handleApproveFromDetail}
                disabled={isSubmitting || loading}
                className="btn btn-success"
                style={{ gap: '0.4rem', fontWeight: '800' }}
              >
                <CheckCircle2 size={16} />
                <span>{isSubmitting ? 'Processing...' : 'Approve Order'}</span>
              </button>
            </>
          ) : (
            queueItem && (
              <span className="badge badge-warning" style={{ padding: '0.45rem 0.85rem', fontSize: '0.76rem' }}>
                <Clock size={13} />
                <span>
                  {detailData?.source === 'rejectedOrders'
                    ? 'In Rejected Requests Queue (Awaiting Correction)'
                    : 'Awaiting Admin Decision (Read-Only)'}
                </span>
              </span>
            )
          )}
        </>
      }
    >
      {loading ? (
        <div style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <Loader2 size={28} className="spin" style={{ marginBottom: '0.75rem', color: 'var(--accent-primary)' }} />
          <div>Fetching complete order details from MongoDB...</div>
        </div>
      ) : errorMsg ? (
        <div
          style={{
            padding: '1.25rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--status-danger-bg)',
            border: '1px solid var(--status-danger-border)',
            color: 'var(--status-danger-text)',
            fontWeight: '700',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
          }}
        >
          <AlertTriangle size={20} />
          <span>{errorMsg}</span>
        </div>
      ) : queueItem ? (
        <div className="odm-container">
          {/* 1. PREVIOUS REJECTION REMARKS & CORRECTIONS COMPARISON */}
          {(queueItem.isResubmission || queueItem.previousRejectionRemarks || queueItem.rejectionRemarks) && (
            <div className="odm-diff-banner">
              <div className="odm-section-header" style={{ borderColor: 'var(--cta-border)' }}>
                <div className="odm-section-title" style={{ color: 'var(--cta-text)' }}>
                  <AlertTriangle size={16} />
                  <span>
                    {queueItem.isResubmission
                      ? `Resubmission Review — Revision #${queueItem.revisionNumber || 1}`
                      : `Rejection Details — Revision #${queueItem.revisionNumber || 1}`}
                  </span>
                </div>
                {queueItem.isResubmission && (
                  <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
                    Prev Rev #{Math.max(0, (queueItem.revisionNumber || 1) - 1)} → Rev #{queueItem.revisionNumber || 1}
                  </span>
                )}
              </div>

              <div className="odm-fields-grid">
                <div className="odm-field" style={{ gridColumn: '1 / -1' }}>
                  <span className="odm-field-label" style={{ color: 'var(--status-danger-text)' }}>
                    Previous Admin Rejection Remarks
                  </span>
                  <span className="odm-field-value" style={{ color: 'var(--text-primary)', fontWeight: '800' }}>
                    "{queueItem.previousRejectionRemarks || queueItem.rejectionRemarks || 'N/A'}"
                  </span>
                </div>

                {historyList.length > 0 && historyList[historyList.length - 1]?.rejectedBy && (
                  <>
                    <div className="odm-field">
                      <span className="odm-field-label">Rejected By</span>
                      <span className="odm-field-value">
                        {historyList[historyList.length - 1].rejectedBy?.name || 'Admin'}
                      </span>
                    </div>
                    <div className="odm-field">
                      <span className="odm-field-label">Rejection Date &amp; Time</span>
                      <span className="odm-field-value">
                        {formatDateTime(historyList[historyList.length - 1].rejectedAt)}
                      </span>
                    </div>
                  </>
                )}

                {queueItem.isResubmission && (
                  <>
                    <div className="odm-field">
                      <span className="odm-field-label">Corrected &amp; Resubmitted By</span>
                      <span className="odm-field-value">
                        {queueItem.requestedBy?.name || 'Purchase'} ({queueItem.requestedBy?.role || 'User'})
                      </span>
                    </div>
                    <div className="odm-field">
                      <span className="odm-field-label">Resubmission Date &amp; Time</span>
                      <span className="odm-field-value">{formatDateTime(queueItem.requestedAt)}</span>
                    </div>
                  </>
                )}
              </div>

              {/* Field-by-field Comparison */}
              {fieldDiffs.length > 0 && (
                <div>
                  <div style={{ fontSize: '0.74rem', fontWeight: '800', color: 'var(--accent-text)', marginBottom: '0.4rem', textTransform: 'uppercase' }}>
                    Highlighted Corrections (Previously Rejected → Resubmitted)
                  </div>
                  <div className="odm-diff-list">
                    {fieldDiffs.map((d, i) => (
                      <div key={i} className="odm-diff-row">
                        <strong style={{ color: 'var(--text-primary)' }}>{d.label}</strong>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span style={{ color: 'var(--status-danger-text)', textDecoration: 'line-through' }}>
                            {d.before}
                          </span>
                          <ArrowRight size={13} color="var(--text-muted)" />
                          <span style={{ color: 'var(--status-success-text)', fontWeight: '800' }}>
                            {d.after}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {historyList.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowHistory((v) => !v)}
                    className="btn btn-ghost"
                    style={{ padding: '0.3rem 0.6rem', fontSize: '0.76rem', gap: '0.35rem' }}
                  >
                    <History size={14} />
                    <span>{showHistory ? 'Hide' : 'Show'} Full Revision History ({historyList.length})</span>
                  </button>
                  {showHistory && (
                    <div style={{ marginTop: '0.45rem', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.76rem' }}>
                      {historyList.map((h, i) => (
                        <div key={i} style={{ padding: '0.5rem 0.75rem', backgroundColor: 'var(--bg-input)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                          <strong style={{ color: 'var(--accent-text)' }}>Revision #{h.revisionNumber || i + 1}</strong>
                          {' • '}
                          <span style={{ color: h.decision === 'Approved' ? 'var(--status-success-text)' : 'var(--status-danger-text)', fontWeight: '700' }}>
                            {h.decision || 'Rejected'}
                          </span>
                          {h.rejectedBy && ` by ${h.rejectedBy.name} (${formatDateTime(h.rejectedAt)})`}
                          {h.rejectionRemarks && `: "${h.rejectionRemarks}"`}
                          {h.resubmittedAt && (
                            <div style={{ color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                              Resubmitted by {h.revisedBy?.name || 'User'} on {formatDateTime(h.resubmittedAt)}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {reqType === 'INVENTORY_EDIT' ? (
            /* Dedicated INVENTORY_EDIT view */
            <>
              <div className="odm-section">
                <div className="odm-section-header">
                  <div className="odm-section-title">
                    <Edit3 size={16} />
                    <span>Inventory Modification Request Details</span>
                  </div>
                  <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
                    Approval Required
                  </span>
                </div>
                <div className="odm-fields-grid">
                  <div className="odm-field">
                    <span className="odm-field-label">Reference SKU</span>
                    <span className="odm-field-value" style={{ fontFamily: 'monospace', color: 'var(--accent-text)' }}>
                      {origItem.sku || queueItem.referenceId}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Coil / Batch No</span>
                    <span className="odm-field-value" style={{ fontFamily: 'monospace' }}>
                      {origItem.coilNo || 'N/A'}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Current Product Name</span>
                    <span className="odm-field-value">{origItem.name || 'N/A'}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Category / Material</span>
                    <span className="odm-field-value">
                      {origItem.category || 'Coils'} • {origItem.materialType || 'Steel'}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Requested By</span>
                    <span className="odm-field-value">
                      {queueItem.requestedBy?.name || 'Purchase Role'} ({queueItem.requestedBy?.role || 'Purchase'})
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Submission Date</span>
                    <span className="odm-field-value">{formatDateTime(queueItem.requestedAt)}</span>
                  </div>
                </div>
              </div>

              {/* Before vs After Field Modifications Table */}
              <div className="odm-section">
                <div className="odm-section-header">
                  <div className="odm-section-title">
                    <Package size={16} />
                    <span>Proposed Field Modifications (Original vs. Proposed)</span>
                  </div>
                </div>
                <div className="table-container">
                  <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                    <thead>
                      <tr>
                        <th>Field Name</th>
                        <th>Original (Current in Database)</th>
                        <th>Proposed (Awaiting Approval)</th>
                        <th style={{ width: '120px' }}>Change Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventoryEditDiffs.map((d, idx) => (
                        <tr
                          key={idx}
                          style={d.isChanged ? { backgroundColor: 'rgba(234, 179, 8, 0.08)' } : {}}
                        >
                          <td style={{ fontWeight: '700' }}>{d.label}</td>
                          <td style={{ color: d.isChanged ? 'var(--status-danger-text)' : 'inherit' }}>
                            {d.before}
                          </td>
                          <td
                            style={{
                              color: d.isChanged ? 'var(--status-success-text)' : 'inherit',
                              fontWeight: d.isChanged ? '800' : 'normal',
                            }}
                          >
                            {d.after}
                          </td>
                          <td>
                            {d.isChanged ? (
                              <span className="badge badge-warning" style={{ fontSize: '0.68rem' }}>
                                Modified
                              </span>
                            ) : (
                              <span className="badge badge-secondary" style={{ fontSize: '0.68rem', opacity: 0.6 }}>
                                Unchanged
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : reqType === 'INVENTORY_DELETE' ? (
            /* Dedicated INVENTORY_DELETE view */
            <>
              <div
                style={{
                  padding: '1.25rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--status-danger-bg)',
                  border: '1px solid var(--status-danger-border)',
                  color: 'var(--status-danger-text)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.85rem',
                  marginBottom: '1rem',
                }}
              >
                <Trash2 size={24} style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: '800', fontSize: '0.95rem', marginBottom: '0.25rem' }}>
                    Permanent Inventory Deletion Request
                  </div>
                  <div style={{ fontSize: '0.82rem', lineHeight: '1.4' }}>
                    The Purchase user has requested to permanently delete this material from stock and remove its record from MongoDB. Review the product snapshot below before approving or rejecting.
                  </div>
                </div>
              </div>

              <div className="odm-section">
                <div className="odm-section-header">
                  <div className="odm-section-title">
                    <Package size={16} />
                    <span>Product Snapshot to be Deleted</span>
                  </div>
                  <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>
                    Marked for Deletion
                  </span>
                </div>

                <div className="odm-fields-grid">
                  <div className="odm-field">
                    <span className="odm-field-label">Product Name</span>
                    <span className="odm-field-value" style={{ fontWeight: '700' }}>{origItem.name || 'N/A'}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">SKU</span>
                    <span className="odm-field-value" style={{ fontFamily: 'monospace' }}>{origItem.sku || queueItem.referenceId}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Coil / Batch Number</span>
                    <span className="odm-field-value" style={{ fontFamily: 'monospace' }}>{origItem.coilNo || 'N/A'}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Category / Material</span>
                    <span className="odm-field-value">{origItem.category || 'Coils'} • {origItem.materialType || 'Steel'}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Grade &amp; Dimensions</span>
                    <span className="odm-field-value">{origItem.grade || '—'} ({origItem.size || '—'})</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Current Stock Quantity</span>
                    <span className="odm-field-value" style={{ fontWeight: '800', color: 'var(--status-danger-text)' }}>
                      {parseFloat(origItem.quantity || 0).toFixed(3)} MT
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Storage Location</span>
                    <span className="odm-field-value">{origItem.location || 'Warehouse'}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Supplier / Mill</span>
                    <span className="odm-field-value">{origItem.supplier || 'N/A'}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Selling Rate / Purchase Rate</span>
                    <span className="odm-field-value">{formatCurrency(origItem.unitPrice || 0)} / {formatCurrency(origItem.costPrice || 0)}</span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Deletion Requested By</span>
                    <span className="odm-field-value">{queueItem.requestedBy?.name || 'Purchase Role'} ({formatDateTime(queueItem.requestedAt)})</span>
                  </div>
                </div>
              </div>
            </>
          ) : reqType === 'PRODUCTION_PLAN' ? (
            /* Dedicated PRODUCTION_PLAN view */
            <>
              <div className="odm-section">
                <div className="odm-section-header">
                  <div className="odm-section-title">
                    <Scissors size={16} />
                    <span>Production Plan Request Details</span>
                  </div>
                  <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
                    Approval Required
                  </span>
                </div>
                <div className="odm-fields-grid">
                  <div className="odm-field">
                    <span className="odm-field-label">Plan / Job ID</span>
                    <span className="odm-field-value" style={{ fontFamily: 'monospace', color: 'var(--accent-text)' }}>
                      {liveOrder.id || queueItem.referenceId}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Processing Line &amp; Machine</span>
                    <span className="odm-field-value">
                      {liveOrder.processingType || 'Cutting'} Line • {liveOrder.machine || 'Machine 1'}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Source Master Coil</span>
                    <span className="odm-field-value" style={{ fontFamily: 'monospace', fontWeight: '700' }}>
                      {liveOrder.coilNo || 'N/A'} {liveOrder.coilName ? `(${liveOrder.coilName})` : ''}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Target Steel Grade</span>
                    <span className="odm-field-value" style={{ fontWeight: '700', color: 'var(--accent-primary)' }}>
                      {liveOrder.grade || 'IS 2062 E250BR'}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Steel Quality / Product Type</span>
                    <span className="odm-field-value">
                      {liveOrder.materialType || 'Hot Rolled (HR)'}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Source Coil Specifications</span>
                    <span className="odm-field-value">
                      {liveOrder.thickness || '—'} × {liveOrder.width || '—'}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Used Coil Weight (MT)</span>
                    <span className="odm-field-value" style={{ fontWeight: '700' }}>
                      {parseFloat(liveOrder.usedCoilWeight || liveOrder.outputWeight || 0).toFixed(3)} MT
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Planned Output Weight (MT)</span>
                    <span className="odm-field-value" style={{ fontWeight: '800', color: 'var(--status-success-text)' }}>
                      {parseFloat(liveOrder.outputWeight || 0).toFixed(3)} MT
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Submitted By</span>
                    <span className="odm-field-value">
                      {queueItem.requestedBy?.name || liveOrder.createdBy?.name || 'Purchase Role'} ({queueItem.requestedBy?.role || 'Purchase'})
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Submission Date</span>
                    <span className="odm-field-value">{formatDateTime(queueItem.requestedAt || liveOrder.createdAt)}</span>
                  </div>
                </div>
              </div>

              {/* Sizes breakdown table */}
              {Array.isArray(liveOrder.cutSizes) && liveOrder.cutSizes.length > 0 && (
                <div className="odm-section">
                  <div className="odm-section-header">
                    <div className="odm-section-title">
                      <Package size={16} />
                      <span>Cut-to-Length Sizes Breakdown</span>
                    </div>
                  </div>
                  <div className="table-container">
                    <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                      <thead>
                        <tr>
                          <th>Cut Length (mm)</th>
                          <th>Pieces</th>
                          <th>Weight (MT)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {liveOrder.cutSizes.map((cs, idx) => (
                          <tr key={idx}>
                            <td>{cs.cutLength || cs.length} mm</td>
                            <td>{cs.numPieces || cs.quantityPcs || 0}</td>
                            <td>{parseFloat(cs.weight || cs.totalWeightMT || 0).toFixed(3)} MT</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {Array.isArray(liveOrder.slitSizes) && liveOrder.slitSizes.length > 0 && (
                <div className="odm-section">
                  <div className="odm-section-header">
                    <div className="odm-section-title">
                      <Package size={16} />
                      <span>Slitting Sizes Breakdown</span>
                    </div>
                  </div>
                  <div className="table-container">
                    <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                      <thead>
                        <tr>
                          <th>Slit Width (mm)</th>
                          <th>Number of Slits</th>
                          <th>Total Weight (MT)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {liveOrder.slitSizes.map((ss, idx) => (
                          <tr key={idx}>
                            <td>{ss.slitWidth} mm</td>
                            <td>{ss.numSlits || 1}</td>
                            <td>{parseFloat(ss.totalWeight || ss.weight || 0).toFixed(3)} MT</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              {/* 2. ORDER INFORMATION */}
              <div className="odm-section">
                <div className="odm-section-header">
                  <div className="odm-section-title">
                    <FileText size={16} />
                    <span>Order Information</span>
                  </div>
                  <span className="badge badge-primary" style={{ fontSize: '0.7rem' }}>
                    {queueItem.module}
                  </span>
                </div>

                <div className="odm-fields-grid">
                  <div className="odm-field">
                    <span className="odm-field-label">
                      {reqType === 'PURCHASE_ORDER' ? 'Purchase Order Number' : reqType === 'ORDER' ? 'Sales Order Number' : 'Reference Number'}
                    </span>
                    <span className="odm-field-value" style={{ fontFamily: 'monospace', color: 'var(--accent-text)' }}>
                      {liveOrder.poNumber || liveOrder.orderId || queueItem.referenceId}
                    </span>
                  </div>

                  <div className="odm-field">
                    <span className="odm-field-label">Current Order Status</span>
                    <span className="odm-field-value">{liveOrder.status || queueItem.status}</span>
                  </div>

                  <div className="odm-field">
                    <span className="odm-field-label">Approval Status</span>
                    <span className="odm-field-value">{liveOrder.approvalStatus || queueItem.status}</span>
                  </div>

                  <div className="odm-field">
                    <span className="odm-field-label">Order / Issue Date</span>
                    <span className="odm-field-value">
                      {formatDateTime(liveOrder.issueDate || liveOrder.date || liveOrder.createdAt || queueItem.requestedAt)}
                    </span>
                  </div>

                  {(liveOrder.expectedDeliveryDate || liveOrder.expiryDate || liveOrder.dueDate) && (
                    <div className="odm-field">
                      <span className="odm-field-label">
                        {liveOrder.expiryDate ? 'Expiry / Delivery Target' : 'Expected Delivery / Due Date'}
                      </span>
                      <span className="odm-field-value">
                        {formatDateTime(liveOrder.expectedDeliveryDate || liveOrder.expiryDate || liveOrder.dueDate)}
                      </span>
                    </div>
                  )}

                  {(liveOrder.vendorName || liveOrder.supplierName || liveOrder.supplier) && (
                    <div className="odm-field">
                      <span className="odm-field-label">Supplier / Vendor Name</span>
                      <span className="odm-field-value">{liveOrder.vendorName || liveOrder.supplierName || liveOrder.supplier}</span>
                    </div>
                  )}

                  {(liveOrder.vendorGstin || liveOrder.gstNumber) && (
                    <div className="odm-field">
                      <span className="odm-field-label">GSTIN</span>
                      <span className="odm-field-value" style={{ fontFamily: 'monospace' }}>
                        {liveOrder.vendorGstin || liveOrder.gstNumber}
                      </span>
                    </div>
                  )}

                  {(liveOrder.vendorEmail || liveOrder.customerEmail) && (
                    <div className="odm-field">
                      <span className="odm-field-label">Email</span>
                      <span className="odm-field-value">{liveOrder.vendorEmail || liveOrder.customerEmail}</span>
                    </div>
                  )}

                  {(liveOrder.vendorPhone || liveOrder.customerPhone) && (
                    <div className="odm-field">
                      <span className="odm-field-label">Phone</span>
                      <span className="odm-field-value">{liveOrder.vendorPhone || liveOrder.customerPhone}</span>
                    </div>
                  )}

                  {liveOrder.customerName && (
                    <div className="odm-field">
                      <span className="odm-field-label">Customer Name</span>
                      <span className="odm-field-value">
                        {liveOrder.customerName} {liveOrder.customerNumber ? `(${liveOrder.customerNumber})` : ''}
                      </span>
                    </div>
                  )}

                  {(liveOrder.deliveryLocation || liveOrder.shippingAddress || liveOrder.location) && (
                    <div className="odm-field">
                      <span className="odm-field-label">Delivery / Storage Location</span>
                      <span className="odm-field-value">
                        {liveOrder.deliveryLocation || liveOrder.shippingAddress || liveOrder.location}
                      </span>
                    </div>
                  )}

                  {liveOrder.billingAddress && (
                    <div className="odm-field">
                      <span className="odm-field-label">Billing Address</span>
                      <span className="odm-field-value">{liveOrder.billingAddress}</span>
                    </div>
                  )}

                  {liveOrder.paymentTerms && (
                    <div className="odm-field">
                      <span className="odm-field-label">Payment Terms</span>
                      <span className="odm-field-value">{liveOrder.paymentTerms}</span>
                    </div>
                  )}

                  {liveOrder.deliveryTerms && (
                    <div className="odm-field">
                      <span className="odm-field-label">Delivery Terms</span>
                      <span className="odm-field-value">{liveOrder.deliveryTerms}</span>
                    </div>
                  )}

                  {liveOrder.creditPeriodDays !== undefined && (
                    <div className="odm-field">
                      <span className="odm-field-label">Credit Period</span>
                      <span className="odm-field-value">{liveOrder.creditPeriodDays} Days</span>
                    </div>
                  )}
                </div>
              </div>

              {/* 3. PRODUCT & ITEM DETAILS */}
              <div className="odm-section">
                <div className="odm-section-header">
                  <div className="odm-section-title">
                    <Package size={16} />
                    <span>Product &amp; Item Details</span>
                  </div>
                  {items.length > 0 && (
                    <span className="badge badge-secondary" style={{ fontSize: '0.7rem' }}>
                      {items.length} Line Item(s)
                    </span>
                  )}
                </div>

                {items.length > 0 ? (
                  <div className="table-container">
                    <table className="custom-table" style={{ fontSize: '0.8rem' }}>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Material / Product</th>
                          <th>Grade</th>
                          <th>Dimensions (mm)</th>
                          <th>Qty (MT)</th>
                          <th>Rate / MT</th>
                          <th>Amount</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((it, idx) => {
                          const qty = parseFloat(it.quantityMT ?? it.quantity ?? 0);
                          const rate = parseFloat(it.ratePerMT ?? it.unitPrice ?? it.basicRate ?? 0);
                          const amt = parseFloat(it.amount ?? it.lineTotal ?? qty * rate);
                          return (
                            <tr key={idx}>
                              <td>{idx + 1}</td>
                              <td>
                                <strong>{it.materialType || it.name || it.productName || 'Steel Material'}</strong>
                                {it.sku && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{it.sku}</div>}
                              </td>
                              <td>{it.grade || '—'}</td>
                              <td>
                                {it.thickness || 0} × {it.width || 0}
                                {it.length ? ` × ${it.length}` : ''}
                              </td>
                              <td style={{ fontWeight: '700' }}>{qty.toFixed(3)} MT</td>
                              <td>{formatCurrency(rate)}</td>
                              <td style={{ fontWeight: '800', color: 'var(--accent-text)' }}>{formatCurrency(amt)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  /* Inventory Inward or Production Plan single-item schema display */
                  <div className="odm-fields-grid">
                    <div className="odm-field">
                      <span className="odm-field-label">Coil / Batch Number</span>
                      <span className="odm-field-value" style={{ fontFamily: 'monospace' }}>
                        {liveOrder.coilNo || queueItem.referenceId}
                      </span>
                    </div>
                    <div className="odm-field">
                      <span className="odm-field-label">Material &amp; Grade</span>
                      <span className="odm-field-value">
                        {liveOrder.materialType || liveOrder.productData?.materialType || 'Steel'} • {liveOrder.grade || liveOrder.productData?.grade || 'IS 2062'}
                      </span>
                    </div>
                    <div className="odm-field">
                      <span className="odm-field-label">Weight (MT)</span>
                      <span className="odm-field-value" style={{ color: 'var(--status-success-text)', fontWeight: '800' }}>
                        {parseFloat(liveOrder.summaryWeightMT || liveOrder.quantity || liveOrder.usedCoilWeight || 0).toFixed(3)} MT
                      </span>
                    </div>
                    {liveOrder.inwardDetails?.basicRate && (
                      <div className="odm-field">
                        <span className="odm-field-label">Basic Rate / MT</span>
                        <span className="odm-field-value">{formatCurrency(liveOrder.inwardDetails.basicRate)}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Totals Breakdown */}
                {(liveOrder.subtotal !== undefined || liveOrder.gstAmount !== undefined || liveOrder.totalAmount !== undefined) && (
                  <div className="odm-totals-bar">
                    {liveOrder.subtotal !== undefined && (
                      <div className="odm-total-item">
                        <span className="odm-field-label">Subtotal</span>
                        <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{formatCurrency(liveOrder.subtotal)}</span>
                      </div>
                    )}
                    {(liveOrder.gstAmount !== undefined || liveOrder.taxAmount !== undefined) && (
                      <div className="odm-total-item">
                        <span className="odm-field-label">GST / Tax ({liveOrder.gstRatePercent || 18}%)</span>
                        <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                          {formatCurrency(liveOrder.gstAmount ?? liveOrder.taxAmount ?? 0)}
                        </span>
                      </div>
                    )}
                    {liveOrder.totalAmount !== undefined && (
                      <div className="odm-total-item">
                        <span className="odm-field-label">Final Order Total</span>
                        <span style={{ fontSize: '1.15rem', fontWeight: '900', color: 'var(--accent-primary)' }}>
                          {formatCurrency(liveOrder.totalAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* 4. ADDITIONAL INFORMATION */}
          <div className="odm-section">
            <div className="odm-section-header">
              <div className="odm-section-title">
                <Info size={16} />
                <span>Additional Information &amp; Audit Metadata</span>
              </div>
            </div>

            <div className="odm-fields-grid">
              <div className="odm-field" style={{ gridColumn: '1 / -1' }}>
                <span className="odm-field-label">Remarks &amp; Notes</span>
                <span className="odm-field-value">
                  {liveOrder.remarks || liveOrder.notes || queueItem.notes || 'No remarks provided.'}
                </span>
              </div>

              <div className="odm-field">
                <span className="odm-field-label">Created / Requested By</span>
                <span className="odm-field-value">
                  {liveOrder.createdBy?.name || queueItem.requestedBy?.name || 'Staff'} (
                  {liveOrder.createdBy?.role || queueItem.requestedBy?.role || 'User'})
                </span>
              </div>

              <div className="odm-field">
                <span className="odm-field-label">Created At</span>
                <span className="odm-field-value">
                  {formatDateTime(liveOrder.createdAt || queueItem.requestedAt)}
                </span>
              </div>

              {(queueItem.revisedBy?.name || liveOrder.updatedAt) && (
                <>
                  <div className="odm-field">
                    <span className="odm-field-label">Last Modified By</span>
                    <span className="odm-field-value">
                      {queueItem.revisedBy?.name || queueItem.requestedBy?.name || 'System'}
                    </span>
                  </div>
                  <div className="odm-field">
                    <span className="odm-field-label">Last Modified At</span>
                    <span className="odm-field-value">
                      {formatDateTime(queueItem.revisedAt || liveOrder.updatedAt)}
                    </span>
                  </div>
                </>
              )}

              {liveOrder._id && (
                <div className="odm-field">
                  <span className="odm-field-label">MongoDB Document ID</span>
                  <span className="odm-field-value" style={{ fontFamily: 'monospace', fontSize: '0.74rem' }}>
                    {String(liveOrder._id)}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
