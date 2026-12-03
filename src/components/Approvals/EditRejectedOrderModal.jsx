import React, { useState, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { useDb } from '../../context/DbContext';
import { apiUrl, getAuthHeaders, safeFetchJson } from '../../utils/api';
import { formatCurrency, formatDate } from '../../utils/formatters';
import {
  AlertTriangle,
  Save,
  Send,
  History,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';

const STEEL_GRADES = [
  'IS 2062 E250BR',
  'IS 2062 E350BR',
  'IS 10578 GR 2',
  'IS 10748 GR 1',
  'IS 10748 GR 3',
  'IS 3502',
  'IS 513 CR1',
  'IS 513 CR2',
  'IS 277 GP',
  'IS 1079 HRPO',
];

const MATERIAL_TYPES = [
  'Hot Rolled (HR)',
  'Cold Rolled (CR)',
  'Galvanized Plain (GP)',
  'Hot Rolled Pickled & Oiled (HRPO)',
  'GPSP (Galvanized Plain Structural)',
  'GL (Galvalume)',
  'Chequered HR Coil',
];

export const EditRejectedOrderModal = ({ isOpen, onClose, rejectedOrder }) => {
  const { updateRejectedOrder, resubmitRejectedOrder, showToast } = useDb();

  const [formData, setFormData] = useState({});
  const [resubmitNotes, setResubmitNotes] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [loadedHistory, setLoadedHistory] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (rejectedOrder && isOpen) {
      const cloned = JSON.parse(JSON.stringify(rejectedOrder.orderData || {}));
      setFormData(cloned);
      setResubmitNotes('');
      setShowHistory(false);
      setLoadedHistory(Array.isArray(rejectedOrder.revisionHistory) ? rejectedOrder.revisionHistory : null);
    }
  }, [rejectedOrder, isOpen]);

  useEffect(() => {
    if (!showHistory || !isOpen || !rejectedOrder?.rejectedId || loadedHistory !== null) return;
    let active = true;
    safeFetchJson(apiUrl('/api/db/rejected-orders/detail'), {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ rejectedId: rejectedOrder.rejectedId }),
    })
      .then(({ res, data }) => {
        if (active && res.ok && data?.success && data.rejectedOrder) {
          setLoadedHistory(Array.isArray(data.rejectedOrder.revisionHistory) ? data.rejectedOrder.revisionHistory : []);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [showHistory, isOpen, rejectedOrder?.rejectedId, loadedHistory]);

  if (!rejectedOrder) return null;

  const reqType = rejectedOrder.requestType;
  const isPO = reqType === 'PURCHASE_ORDER';
  const isOrder = reqType === 'ORDER';
  const isInward = reqType === 'INVENTORY_INWARD';
  const isPlan = reqType === 'PRODUCTION_PLAN';

  // Helper: recalc PO totals when items change
  const recalcPoTotals = (items, gstRate = 18) => {
    const sub = items.reduce((s, it) => {
      const qty = parseFloat(it.quantityMT) || 0;
      const rate = parseFloat(it.ratePerMT) || 0;
      return s + qty * rate;
    }, 0);
    const gst = (sub * (parseFloat(gstRate) || 18)) / 100;
    const total = sub + gst;
    return {
      subtotal: parseFloat(sub.toFixed(2)),
      gstAmount: parseFloat(gst.toFixed(2)),
      totalAmount: parseFloat(total.toFixed(2)),
      totalMT: parseFloat(
        items.reduce((s, it) => s + (parseFloat(it.quantityMT) || 0), 0).toFixed(3)
      ),
    };
  };

  // Helper: recalc Sales Order totals when items change
  const recalcOrderTotals = (items) => {
    const total = items.reduce((s, it) => {
      const qty = parseFloat(it.quantity || it.quantityMT || 0);
      const basic = parseFloat(it.basicRate || 0);
      const load = parseFloat(it.loadingExpense || 0);
      const frt = parseFloat(it.freight || 0);
      const netRate = basic > 0 ? basic + load + frt : parseFloat(it.unitPrice || 0);
      return s + qty * netRate;
    }, 0);
    return {
      totalAmount: parseFloat(total.toFixed(2)),
    };
  };

  const handlePoItemChange = (idx, field, value) => {
    const nextItems = [...(formData.items || [])];
    const item = { ...nextItems[idx], [field]: value };
    const qty = parseFloat(item.quantityMT) || 0;
    const rate = parseFloat(item.ratePerMT) || 0;
    item.amount = parseFloat((qty * rate).toFixed(2));
    item.pendingMT = Math.max(0, parseFloat((qty - (parseFloat(item.receivedMT) || 0)).toFixed(3)));
    nextItems[idx] = item;
    const totals = recalcPoTotals(nextItems, formData.gstRatePercent || 18);
    setFormData((prev) => ({ ...prev, items: nextItems, ...totals }));
  };

  const handleOrderItemChange = (idx, field, value) => {
    const nextItems = [...(formData.items || [])];
    const item = { ...nextItems[idx], [field]: value };
    if (field === 'quantity') {
      item.quantityMT = parseFloat(value) || 0;
    }
    const qty = parseFloat(item.quantity || item.quantityMT || 0);
    const basic = parseFloat(item.basicRate || 0);
    const load = parseFloat(item.loadingExpense || 0);
    const frt = parseFloat(item.freight || 0);
    if (basic > 0) {
      item.unitPrice = basic + load + frt;
    }
    item.lineTotal = parseFloat((qty * (parseFloat(item.unitPrice) || 0)).toFixed(2));
    nextItems[idx] = item;
    const totals = recalcOrderTotals(nextItems);
    setFormData((prev) => ({ ...prev, items: nextItems, ...totals }));
  };

  const handleInwardFieldChange = (field, value) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'summaryWeightMT') {
        const wt = parseFloat(value) || 0;
        if (next.inwardDetails) {
          next.inwardDetails = { ...next.inwardDetails, receivedMT: wt };
        }
        if (next.productData) {
          next.productData = { ...next.productData, quantity: wt, billedWeight: wt, weight: `${wt} MT` };
        }
      }
      if (field === 'coilNo') {
        if (next.inwardDetails) next.inwardDetails = { ...next.inwardDetails, coilNo: value };
        if (next.productData) next.productData = { ...next.productData, coilNo: value };
      }
      if (field === 'location') {
        if (next.inwardDetails) next.inwardDetails = { ...next.inwardDetails, location: value };
        if (next.productData) next.productData = { ...next.productData, location: value };
      }
      if (field === 'basicRate' && next.productData) {
        next.productData = { ...next.productData, unitPrice: parseFloat(value) || 0 };
      }
      return next;
    });
  };

  const validateBeforeSubmit = () => {
    if (isPO) {
      if (!formData.vendorName?.trim()) {
        return 'Vendor / Supplier Name is required.';
      }
      if (!Array.isArray(formData.items) || formData.items.length === 0) {
        return 'Purchase Order must have at least one line item.';
      }
      for (const it of formData.items) {
        if ((parseFloat(it.quantityMT) || 0) <= 0) {
          return 'All Purchase Order items must have Quantity (MT) greater than 0.';
        }
      }
    } else if (isOrder) {
      if (!formData.customerName?.trim()) {
        return 'Customer Name is required.';
      }
      if (!Array.isArray(formData.items) || formData.items.length === 0) {
        return 'Sale Order must have at least one line item.';
      }
      for (const it of formData.items) {
        if ((parseFloat(it.quantity || it.quantityMT) || 0) <= 0) {
          return 'All Order items must have Quantity (MT) greater than 0.';
        }
      }
    } else if (isInward) {
      if ((parseFloat(formData.summaryWeightMT) || 0) <= 0) {
        return 'Inward Weight (MT) must be greater than 0.';
      }
    }
    return null;
  };

  const handleSaveDraft = async () => {
    setIsSaving(true);
    try {
      const res = await updateRejectedOrder(rejectedOrder.rejectedId, formData);
      if (res.success) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleResubmit = async (e) => {
    e.preventDefault();
    const err = validateBeforeSubmit();
    if (err) {
      showToast({ type: 'error', title: 'Validation Error', message: err });
      return;
    }

    setIsSaving(true);
    try {
      let updatedTitle = rejectedOrder.title;
      let updatedDescription = rejectedOrder.description;

      if (isPO) {
        const totalMT = (formData.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
        updatedTitle = `PO #${rejectedOrder.referenceId} - ${formData.vendorName}`;
        updatedDescription = `Purchase Order for ${formData.vendorName} (${(formData.items || []).length} items, total ${totalMT.toFixed(3)} MT)`;
      } else if (isOrder) {
        updatedTitle = `Sale Order #${rejectedOrder.referenceId} - ${formData.customerName}`;
        updatedDescription = `Sale Order for ${formData.customerName} (${(formData.items || []).length} items, total ${formatCurrency(formData.totalAmount || 0)})`;
      } else if (isInward) {
        updatedDescription = `${formData.mode === 'PO_LINKED' ? `PO Inward (${formData.poNumber})` : 'Direct Inward'} • ${parseFloat(formData.summaryWeightMT || 0).toFixed(3)} MT`;
      }

      const res = await resubmitRejectedOrder(rejectedOrder.rejectedId, formData, {
        title: updatedTitle,
        description: updatedDescription,
        notes: resubmitNotes.trim() || `Corrected & resubmitted (Revision #${rejectedOrder.revisionNumber || 1})`,
      });
      if (res.success) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const historyList = Array.isArray(loadedHistory)
    ? loadedHistory
    : Array.isArray(rejectedOrder.revisionHistory)
    ? rejectedOrder.revisionHistory
    : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Edit & Resubmit Rejected ${rejectedOrder.module} (${rejectedOrder.referenceId})`}
      maxWidth="840px"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-secondary" disabled={isSaving}>
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSaveDraft}
            className="btn btn-outline"
            disabled={isSaving}
            style={{ gap: '0.4rem' }}
          >
            <Save size={15} />
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            onClick={handleResubmit}
            className="btn btn-warning"
            disabled={isSaving}
            style={{ gap: '0.4rem', fontWeight: '800' }}
          >
            <Send size={15} />
            <span>{isSaving ? 'Resubmitting...' : 'Resubmit for Approval'}</span>
          </button>
        </>
      }
    >
      <form onSubmit={handleResubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        {/* Locked Original Identifier Banner */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            padding: '0.65rem 0.9rem',
            backgroundColor: 'var(--bg-input)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-sm)',
            fontSize: '0.8rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Lock size={14} color="var(--accent-primary)" />
            <span style={{ color: 'var(--text-secondary)' }}>Original Record ID:</span>
            <strong style={{ color: 'var(--accent-text)', fontFamily: 'monospace' }}>
              {rejectedOrder.referenceId}
            </strong>
          </div>
          <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
            Revision #{rejectedOrder.revisionNumber || 1}
          </span>
        </div>

        {/* Prominent Admin Rejection Remarks Banner */}
        <div
          style={{
            padding: '0.95rem 1.1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--status-danger-bg)',
            border: '1.5px solid var(--status-danger-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--status-danger-text)', fontWeight: '800', fontSize: '0.86rem' }}>
            <AlertTriangle size={17} />
            <span>Admin Rejection Remarks — Correction Required</span>
          </div>
          <div style={{ color: 'var(--text-primary)', fontSize: '0.88rem', fontWeight: '700', paddingLeft: '1.55rem' }}>
            "{rejectedOrder.rejectionRemarks}"
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem', paddingLeft: '1.55rem' }}>
            Rejected by {rejectedOrder.rejectedBy?.name || 'Admin'} on {formatDate(rejectedOrder.rejectedAt)}
          </div>
        </div>

        {/* Revision History Toggle */}
        {historyList.length > 0 && (
          <div>
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="btn btn-ghost"
              style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem', gap: '0.35rem' }}
            >
              <History size={14} />
              <span>{showHistory ? 'Hide' : 'View'} Revision &amp; Rejection History ({historyList.length})</span>
            </button>
            {showHistory && (
              <div
                style={{
                  marginTop: '0.5rem',
                  padding: '0.75rem 0.9rem',
                  backgroundColor: 'var(--bg-input)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-sm)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  fontSize: '0.76rem',
                }}
              >
                {historyList.map((h, i) => (
                  <div key={i} style={{ borderBottom: i < historyList.length - 1 ? '1px dashed var(--border-color)' : 'none', paddingBottom: '0.4rem' }}>
                    <strong style={{ color: 'var(--accent-text)' }}>Revision #{h.revisionNumber || i + 1}</strong>
                    {' — '}
                    <span style={{ color: 'var(--status-danger-text)', fontWeight: '700' }}>
                      {h.decision || 'Rejected'}
                    </span>
                    {' by '}
                    {h.rejectedBy?.name || 'Admin'} ({formatDate(h.rejectedAt)}):{' '}
                    <span style={{ color: 'var(--text-primary)' }}>"{h.rejectionRemarks}"</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ── PURCHASE ORDER EDIT FORM ── */}
        {isPO && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.8rem' }}>
              <div className="input-group">
                <label className="input-label">Supplier / Vendor Name *</label>
                <input
                  type="text"
                  className="input-field"
                  value={formData.vendorName || ''}
                  onChange={(e) => setFormData((p) => ({ ...p, vendorName: e.target.value }))}
                  required
                />
              </div>
              <div className="input-group">
                <label className="input-label">Vendor GSTIN</label>
                <input
                  type="text"
                  className="input-field"
                  value={formData.vendorGstin || ''}
                  onChange={(e) => setFormData((p) => ({ ...p, vendorGstin: e.target.value.toUpperCase() }))}
                />
              </div>
              <div className="input-group">
                <label className="input-label">Delivery Location</label>
                <input
                  type="text"
                  className="input-field"
                  value={formData.deliveryLocation || ''}
                  onChange={(e) => setFormData((p) => ({ ...p, deliveryLocation: e.target.value }))}
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <label className="input-label" style={{ color: 'var(--accent-text)' }}>
                Purchase Order Line Items ({(formData.items || []).length})
              </label>
              {(formData.items || []).map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '0.85rem',
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                    gap: '0.65rem',
                  }}
                >
                  <div className="input-group">
                    <label className="input-label">Grade</label>
                    <input
                      type="text"
                      className="input-field"
                      value={item.grade || ''}
                      onChange={(e) => handlePoItemChange(idx, 'grade', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label">Thickness (mm)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input-field"
                      value={item.thickness ?? ''}
                      onChange={(e) => handlePoItemChange(idx, 'thickness', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label">Width (mm)</label>
                    <input
                      type="number"
                      className="input-field"
                      value={item.width ?? ''}
                      onChange={(e) => handlePoItemChange(idx, 'width', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label" style={{ color: 'var(--accent-primary)' }}>Quantity (MT) *</label>
                    <input
                      type="number"
                      step="0.001"
                      className="input-field"
                      value={item.quantityMT ?? ''}
                      onChange={(e) => handlePoItemChange(idx, 'quantityMT', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label" style={{ color: 'var(--accent-primary)' }}>Rate / MT (₹)</label>
                    <input
                      type="number"
                      step="50"
                      className="input-field"
                      value={item.ratePerMT ?? ''}
                      onChange={(e) => handlePoItemChange(idx, 'ratePerMT', e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="input-group">
              <label className="input-label">PO Remarks</label>
              <input
                type="text"
                className="input-field"
                value={formData.remarks || ''}
                onChange={(e) => setFormData((p) => ({ ...p, remarks: e.target.value }))}
              />
            </div>

            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--bg-surface-elevated)',
                borderRadius: 'var(--radius-sm)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Total Weight: <strong>{(formData.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0).toFixed(3)} MT</strong>
              </span>
              <span style={{ fontSize: '1.05rem', fontWeight: '900', color: 'var(--accent-primary)' }}>
                Grand Total (incl. GST): {formatCurrency(formData.totalAmount || 0)}
              </span>
            </div>
          </div>
        )}

        {/* ── SALES / ORDER EDIT FORM ── */}
        {isOrder && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.8rem' }}>
              <div className="input-group">
                <label className="input-label">Customer Name *</label>
                <input
                  type="text"
                  className="input-field"
                  value={formData.customerName || ''}
                  onChange={(e) => setFormData((p) => ({ ...p, customerName: e.target.value }))}
                  required
                />
              </div>
              <div className="input-group">
                <label className="input-label">GST Number</label>
                <input
                  type="text"
                  className="input-field"
                  value={formData.gstNumber || ''}
                  onChange={(e) => setFormData((p) => ({ ...p, gstNumber: e.target.value.toUpperCase() }))}
                />
              </div>
              <div className="input-group">
                <label className="input-label">Credit Period (Days)</label>
                <input
                  type="number"
                  className="input-field"
                  value={formData.creditPeriodDays ?? 30}
                  onChange={(e) => setFormData((p) => ({ ...p, creditPeriodDays: parseInt(e.target.value) || 0 }))}
                />
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <label className="input-label" style={{ color: 'var(--accent-text)' }}>
                Order Line Items ({(formData.items || []).length})
              </label>
              {(formData.items || []).map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '0.85rem',
                    backgroundColor: 'var(--bg-input)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-md)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
                    gap: '0.65rem',
                  }}
                >
                  <div className="input-group">
                    <label className="input-label">Grade</label>
                    <input
                      type="text"
                      className="input-field"
                      value={item.grade || ''}
                      onChange={(e) => handleOrderItemChange(idx, 'grade', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label">Thickness (mm)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="input-field"
                      value={item.thickness ?? ''}
                      onChange={(e) => handleOrderItemChange(idx, 'thickness', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label">Width (mm)</label>
                    <input
                      type="number"
                      className="input-field"
                      value={item.width ?? ''}
                      onChange={(e) => handleOrderItemChange(idx, 'width', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label" style={{ color: 'var(--accent-primary)' }}>Quantity (MT) *</label>
                    <input
                      type="number"
                      step="0.001"
                      className="input-field"
                      value={item.quantity ?? item.quantityMT ?? ''}
                      onChange={(e) => handleOrderItemChange(idx, 'quantity', e.target.value)}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label" style={{ color: 'var(--accent-primary)' }}>Basic Rate (₹/MT)</label>
                    <input
                      type="number"
                      step="50"
                      className="input-field"
                      value={item.basicRate ?? item.unitPrice ?? ''}
                      onChange={(e) => handleOrderItemChange(idx, 'basicRate', e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="input-group">
              <label className="input-label">Order Remarks</label>
              <input
                type="text"
                className="input-field"
                value={formData.remarks || formData.notes || ''}
                onChange={(e) => setFormData((p) => ({ ...p, remarks: e.target.value, notes: e.target.value }))}
              />
            </div>

            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--bg-surface-elevated)',
                borderRadius: 'var(--radius-sm)',
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: '1.05rem', fontWeight: '900', color: 'var(--accent-primary)' }}>
                Order Total: {formatCurrency(formData.totalAmount || 0)}
              </span>
            </div>
          </div>
        )}

        {/* ── INVENTORY INWARD EDIT FORM ── */}
        {isInward && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.8rem' }}>
            <div className="input-group">
              <label className="input-label">Coil / Batch Number</label>
              <input
                type="text"
                className="input-field"
                value={formData.coilNo || ''}
                onChange={(e) => handleInwardFieldChange('coilNo', e.target.value)}
              />
            </div>
            <div className="input-group">
              <label className="input-label" style={{ color: 'var(--accent-primary)' }}>Inward Weight (MT) *</label>
              <input
                type="number"
                step="0.001"
                className="input-field"
                value={formData.summaryWeightMT ?? ''}
                onChange={(e) => handleInwardFieldChange('summaryWeightMT', e.target.value)}
                required
              />
            </div>
            <div className="input-group">
              <label className="input-label">Vendor / Supplier</label>
              <input
                type="text"
                className="input-field"
                value={formData.vendorName || formData.supplierName || ''}
                onChange={(e) => handleInwardFieldChange('supplierName', e.target.value)}
              />
            </div>
            <div className="input-group">
              <label className="input-label">Storage Yard / Location</label>
              <input
                type="text"
                className="input-field"
                value={formData.location || ''}
                onChange={(e) => handleInwardFieldChange('location', e.target.value)}
              />
            </div>
          </div>
        )}

        {/* ── PRODUCTION PLAN EDIT FORM ── */}
        {isPlan && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.8rem' }}>
            <div className="input-group">
              <label className="input-label">Master Coil No</label>
              <input
                type="text"
                className="input-field"
                value={formData.coilNo || ''}
                onChange={(e) => setFormData((p) => ({ ...p, coilNo: e.target.value }))}
              />
            </div>
            <div className="input-group">
              <label className="input-label">Used Coil Weight (MT)</label>
              <input
                type="number"
                step="0.001"
                className="input-field"
                value={formData.usedCoilWeight ?? ''}
                onChange={(e) => setFormData((p) => ({ ...p, usedCoilWeight: parseFloat(e.target.value) || 0 }))}
              />
            </div>
            <div className="input-group">
              <label className="input-label">Grade</label>
              <select
                className="input-field"
                value={formData.grade || 'IS 2062 E250BR'}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormData((p) => ({
                    ...p,
                    grade: val,
                    materialType: val === 'IS 3502' ? 'Chequered HR Coil' : (p.materialType || 'Hot Rolled (HR)'),
                  }));
                }}
              >
                {STEEL_GRADES.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            <div className="input-group">
              <label className="input-label">Steel Quality / Product Type</label>
              <select
                className="input-field"
                value={formData.materialType || 'Hot Rolled (HR)'}
                onChange={(e) => setFormData((p) => ({ ...p, materialType: e.target.value }))}
              >
                {MATERIAL_TYPES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Resubmission Note */}
        <div className="input-group">
          <label className="input-label" style={{ color: 'var(--accent-secondary)' }}>
            Correction / Resubmission Notes for Admin
          </label>
          <input
            type="text"
            className="input-field"
            value={resubmitNotes}
            onChange={(e) => setResubmitNotes(e.target.value)}
            placeholder="Describe what was corrected (e.g., Updated quantity as requested)..."
          />
        </div>
      </form>
    </Modal>
  );
};
