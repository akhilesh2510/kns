import React from 'react';
import { Clock, CheckCircle2, Trash2, Truck } from 'lucide-react';
import { useInventory } from '../../context/InventoryContext';
import { usePurchaseOrders } from '../../context/PurchaseOrderContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { useDialog } from '../../context/DialogContext';
import { formatDate } from '../../utils/formatters';

/**
 * Shared approval queue for Purchase-submitted inward shipments awaiting Admin approval.
 */
export const PendingInwardQueue = ({ filterMode = 'ALL' }) => {
  const { pendingInwards = [], addProduct } = useInventory();
  const { receivePOItemStock } = usePurchaseOrders();
  const { isAdmin } = useAuth();
  const { showToast, approveApprovalRequest, rejectApprovalRequest } = useDb();
  const { confirm, prompt } = useDialog();

  const visibleInwards = filterMode === 'ALL'
    ? pendingInwards
    : pendingInwards.filter(req => req.mode === filterMode);

  if (visibleInwards.length === 0) return null;

  const handleApproveInward = async (req) => {
    if (!isAdmin) return;
    const isPO = req.mode === 'PO_LINKED';
    const weightMT = parseFloat(req.summaryWeightMT || 0);

    const ok = await confirm({
      title: 'Approve Inward Stock Shipment',
      message: 'Review inward shipment details before adding stock to active Inventory:',
      details: [
        { label: 'Request ID', value: req.requestId || req.id, highlight: true },
        { label: 'Inward Type', value: isPO ? `PO Inward (${req.poNumber})` : 'Direct Inward Entry' },
        { label: 'Supplier / Vendor', value: req.vendorName || req.supplierName || 'Direct' },
        { label: 'Specification', value: req.itemLabel || 'Steel Material' },
        { label: 'Net Weight', value: `${weightMT.toFixed(3)} MT`, color: 'var(--status-success-text)' },
        { label: 'Coil / Batch No', value: req.coilNo || 'Auto-Generated' },
        { label: 'Storage Yard', value: req.location || 'Warehouse' },
        { label: 'Submitted By', value: req.submittedBy?.name ? `${req.submittedBy.name} (${req.submittedBy.role})` : 'Purchase' }
      ],
      confirmText: 'Approve & Add to Inventory',
      variant: 'success'
    });

    if (!ok) return;

    const res = await approveApprovalRequest(req.requestId || req.id);
    if (res && res.success) {
      if (isPO) {
        receivePOItemStock(req.poId, req.itemIndex, req.inwardDetails);
      } else if (req.productData) {
        addProduct(req.productData);
      }
    }
  };

  const handleRejectInward = async (req) => {
    if (!isAdmin) return;
    const reason = await prompt({
      title: 'Reject Inward Shipment Request',
      message: `Enter rejection reason for inward request ${req.requestId || req.id}:`,
      details: [
        { label: 'Request ID', value: req.requestId || req.id, highlight: true },
        { label: 'Source', value: req.mode === 'PO_LINKED' ? `PO ${req.poNumber}` : 'Direct Entry' },
        { label: 'Weight', value: `${parseFloat(req.summaryWeightMT || 0).toFixed(3)} MT` }
      ],
      defaultValue: 'Discrepancy in inward details',
      placeholder: 'Enter rejection reason...',
      confirmText: 'Reject Inward',
      variant: 'danger'
    });

    if (!reason) return;
    await rejectApprovalRequest(req.requestId || req.id, reason);
  };

  return (
    <div
      className="glass-card"
      style={{
        padding: '1.15rem 1.25rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem',
        border: '1.5px solid var(--cta-border)',
        backgroundColor: 'var(--cta-bg)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div style={{
            width: '34px',
            height: '34px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--cta-border)'
          }}>
            <Clock size={18} color="var(--cta-text)" />
          </div>
          <div>
            <h3 style={{ fontSize: '0.98rem', fontWeight: '800', color: 'var(--cta-text)', margin: 0 }}>
              Inward Shipments Awaiting Admin Approval ({visibleInwards.length})
            </h3>
            <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
              {isAdmin
                ? 'Review inward shipment requests submitted by Purchase before adding stock to Inventory.'
                : 'Inward shipments you submitted are held here until approved by the Administrator.'}
            </span>
          </div>
        </div>
        <span className="badge badge-warning" style={{ fontSize: '0.74rem', fontWeight: '800' }}>
          {visibleInwards.length} Pending Approval
        </span>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '0.85rem' }}>
        {visibleInwards.map(req => {
          const isPO = req.mode === 'PO_LINKED';
          const weightMT = parseFloat(req.summaryWeightMT || 0);
          return (
            <div
              key={req.id}
              style={{
                padding: '0.95rem 1rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span className={`badge ${isPO ? 'badge-primary' : 'badge-warning'}`} style={{ fontSize: '0.68rem' }}>
                      {isPO ? `PO: ${req.poNumber}` : 'Direct Inward'}
                    </span>
                    <strong style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                      {req.coilNo || req.id}
                    </strong>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                    {req.itemLabel}
                  </div>
                </div>
                <strong style={{ color: 'var(--status-success-text)', fontSize: '0.95rem', whiteSpace: 'nowrap' }}>
                  +{weightMT.toFixed(3)} MT
                </strong>
              </div>

              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.35rem' }}>
                <span>Vendor: <strong style={{ color: 'var(--text-primary)' }}>{req.vendorName || req.supplierName || 'Direct'}</strong></span>
                <span>Yard: <strong style={{ color: 'var(--text-primary)' }}>{req.location || 'Warehouse'}</strong></span>
              </div>

              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                Submitted by {req.submittedBy?.name || 'Purchase'} ({req.submittedBy?.role || 'Purchase'}) • {req.submittedAt ? formatDate(req.submittedAt) : 'Today'}
              </div>

              {isAdmin ? (
                <div style={{ display: 'flex', gap: '0.45rem', marginTop: '0.2rem' }}>
                  <button
                    type="button"
                    onClick={() => handleApproveInward(req)}
                    className="btn btn-success"
                    style={{
                      flex: 1,
                      padding: '0.4rem 0.7rem',
                      fontSize: '0.76rem',
                      fontWeight: '800',
                      justifyContent: 'center',
                      gap: '0.35rem'
                    }}
                  >
                    <CheckCircle2 size={14} />
                    <span>Approve &amp; Add Stock</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectInward(req)}
                    className="btn btn-outline"
                    style={{
                      padding: '0.4rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: '700',
                      color: 'var(--status-danger-text)',
                      borderColor: 'var(--status-danger-border)',
                      gap: '0.3rem'
                    }}
                  >
                    <Trash2 size={13} />
                    <span>Reject</span>
                  </button>
                </div>
              ) : (
                <div style={{
                  padding: '0.38rem 0.6rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--cta-bg)',
                  border: '1px solid var(--cta-border)',
                  color: 'var(--cta-text)',
                  fontSize: '0.74rem',
                  fontWeight: '700',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.35rem'
                }}>
                  <Truck size={13} />
                  <span>Submitted to Admin for Approval</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
