import React, { useState } from 'react';
import { usePurchaseOrders, getEffectivePOStatus, getMonthEndDate, getPOExpiryDate, isSpecialExtendedExpiryVendor } from '../../context/PurchaseOrderContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { useDialog } from '../../context/DialogContext';
import { formatCurrency, formatDate, inferMaterialTypeFromGrade } from '../../utils/formatters';
import { generatePurchaseOrderPDF } from '../../utils/pdfGenerator';
import { CreatePurchaseOrderModal } from './CreatePurchaseOrderModal';
import { ReceivePOStockModal } from './ReceivePOStockModal';
import { PendingInwardQueue } from '../Inventory/PendingInwardQueue';
import { 
  FileCheck, 
  Plus, 
  Download, 
  PackageCheck, 
  Building, 
  Clock, 
  TrendingUp, 
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Trash2,
  Calendar,
  Layers,
  ShoppingBag,
  Scale,
  Eye,
  ShieldAlert
} from 'lucide-react';

export const PurchaseOrdersView = () => {
  const { purchaseOrders, approvePurchaseOrder, rejectPurchaseOrder, cancelPurchaseOrder, deletePurchaseOrder } = usePurchaseOrders();
  const { currentUser, isAdmin, isWorker, isManager, canCreatePurchaseOrder, canApprovePurchaseOrders, canReceivePOStock } = useAuth();
  const { showToast } = useDb();
  const { confirm, prompt } = useDialog();

  const [statusFilter, setStatusFilter] = useState('All');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [receivingPo, setReceivingPo] = useState(null);

  // Compute effective PO list with month-end expiry evaluations
  const computedOrders = purchaseOrders.map(po => {
    const effStatus = getEffectivePOStatus(po);
    return {
      ...po,
      effectiveStatus: effStatus
    };
  });

  // Separate unapproved pending orders from officially approved Purchase Orders
  const pendingOrders = computedOrders.filter(po => 
    po.status === 'Pending Approval' || po.approvalStatus === 'Pending Approval'
  );

  const approvedOrders = computedOrders.filter(po => 
    po.status !== 'Pending Approval' && po.approvalStatus !== 'Pending Approval'
  );

  // Orders displayed based on selected filter:
  // - 'All': Shows ONLY approved purchase orders in the official Purchase Orders module
  // - 'Pending Approval': Shows pending orders awaiting Admin review and approval
  // - Other statuses ('Issued', 'Partially Received', etc.): filtered from approvedOrders
  const filteredOrders = statusFilter === 'Pending Approval'
    ? pendingOrders
    : statusFilter === 'All'
      ? approvedOrders
      : approvedOrders.filter(po => po.effectiveStatus === statusFilter);

  // Official PO Module Metrics (strictly based on approved Purchase Orders)
  const totalPosCount = approvedOrders.length;
  const totalOrderedMT = approvedOrders.reduce((sum, po) => {
    if (po.effectiveStatus === 'Cancelled') return sum;
    const poMT = (po.items || []).reduce((iSum, item) => iSum + (parseFloat(item.quantityMT) || 0), 0);
    return sum + poMT;
  }, 0);

  const totalReceivedMT = approvedOrders.reduce((sum, po) => {
    if (po.effectiveStatus === 'Cancelled') return sum;
    const poRecMT = (po.items || []).reduce((iSum, item) => iSum + (parseFloat(item.receivedMT) || 0), 0);
    return sum + poRecMT;
  }, 0);

  const totalPendingMT = Math.max(0, totalOrderedMT - totalReceivedMT);

  const totalSpendINR = approvedOrders.reduce((sum, po) => {
    if (po.effectiveStatus === 'Cancelled') return sum;
    return sum + (parseFloat(po.totalAmount) || 0);
  }, 0);

  const activePosCount = approvedOrders.filter(po => po.effectiveStatus === 'Issued' || po.effectiveStatus === 'Partially Received').length;
  const expiredPosCount = approvedOrders.filter(po => po.effectiveStatus === 'Expired').length;
  const pendingApprovalPosCount = pendingOrders.length;

  const handleDownloadPdf = (po) => {
    generatePurchaseOrderPDF(po);
  };

  const handleApprovePo = async (po) => {
    const poTotalMT = (po.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
    const specs = (po.items || []).map(i => ({
      spec: `${i.thickness || ''} × ${i.width || ''} ${i.length ? `× ${i.length}` : ''} (${i.grade || i.materialType || 'Steel'})`.trim(),
      quantity: `${parseFloat(i.quantityMT || 0).toFixed(3)} MT`
    }));

    const ok = await confirm({
      title: 'Approve & Issue Purchase Order',
      message: 'Review order specifications below before granting Admin approval to issue this Purchase Order:',
      details: [
        { label: 'PO Reference', value: po.poNumber, highlight: true },
        { label: 'Supplier / Vendor', value: po.vendorName, bold: true },
        { label: 'Total Volume', value: `${poTotalMT.toFixed(3)} MT`, color: 'var(--cta-text)' },
        { label: 'Gross Value', value: po.totalAmount ? `₹${parseFloat(po.totalAmount).toLocaleString('en-IN')}` : 'N/A', color: 'var(--status-success-text)' },
        { label: 'Delivery Location', value: po.deliveryLocation || 'Plant Yard' },
        { label: 'Prepared By', value: po.createdBy?.name ? `${po.createdBy.name} (${po.createdBy.role})` : 'Purchase' }
      ],
      itemsSummary: specs.length > 0 ? specs : null,
      confirmText: 'Approve & Add to Purchase Orders',
      variant: 'success'
    });
    if (!ok) return;

    const res = await approvePurchaseOrder(po.id, currentUser);
    if (res && res.success) {
      showToast({
        type: 'success',
        title: 'Purchase Order Approved',
        message: `PO ${po.poNumber} has been approved and officially added to active Purchase Orders.`
      });
    } else {
      showToast({
        type: 'error',
        title: 'Approval Failed',
        message: res?.message || `Could not approve PO ${po.poNumber}. Please try again.`
      });
    }
  };

  const handleRejectPo = async (po) => {
    const poTotalMT = (po.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
    const reason = await prompt({
      title: 'Reject Purchase Order',
      message: `Specify reason for rejecting Purchase Order ${po.poNumber}:`,
      details: [
        { label: 'PO Reference', value: po.poNumber, highlight: true },
        { label: 'Supplier', value: po.vendorName },
        { label: 'Total Volume', value: `${poTotalMT.toFixed(3)} MT` }
      ],
      defaultValue: 'Commercial terms not approved',
      placeholder: 'Enter rejection reason...',
      confirmText: 'Reject Purchase Order',
      variant: 'danger'
    });
    if (!reason) return;

    const res = await rejectPurchaseOrder(po.id, reason, currentUser);
    if (res && res.success) {
      showToast({
        type: 'info',
        title: 'Purchase Order Rejected',
        message: `PO ${po.poNumber} has been rejected.`
      });
    } else {
      showToast({
        type: 'error',
        title: 'Rejection Failed',
        message: res?.message || `Could not reject PO ${po.poNumber}. Please try again.`
      });
    }
  };

  const handleCancelPo = async (po) => {
    const ok = await confirm({
      title: 'Cancel Purchase Order',
      message: `Are you sure you want to cancel Purchase Order ${po.poNumber} to ${po.vendorName}?`,
      confirmText: 'Cancel Purchase Order',
      variant: 'danger'
    });
    if (!ok) return;

    cancelPurchaseOrder(po.id, 'Cancelled by user');
    showToast({
      type: 'info',
      title: 'Purchase Order Cancelled',
      message: `PO ${po.poNumber} has been marked as Cancelled.`
    });
  };

  const handleDeletePo = async (po) => {
    const ok = await confirm({
      title: 'Delete Purchase Order',
      message: `Are you sure you want to permanently delete Purchase Order ${po.poNumber}? This action cannot be undone.`,
      confirmText: 'Delete Permanently',
      variant: 'danger'
    });
    if (!ok) return;

    deletePurchaseOrder(po.id);
    showToast({
      type: 'success',
      title: 'Purchase Order Deleted',
      message: `PO ${po.poNumber} has been deleted.`
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      
      {/* Top Header Banner & Create Button */}
      <div 
        className="glass-card"
        style={{
          padding: '1.25rem 1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          background: 'var(--bg-subtle)',
          borderColor: 'var(--bg-subtle-border)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{
            width: '42px',
            height: '42px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--bg-subtle-border)'
          }}>
            <FileCheck size={22} color="var(--accent-text)" />
          </div>
          <div>
            <h2 style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)' }}>
              Steel Mill Purchase Orders &amp; Material Procurement Pipeline
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Size-Wise Material Tracking (Ordered, Received &amp; Pending MT) • Month-End Auto Expiration Controls
            </p>
          </div>
        </div>

        {isAdmin || isManager ? (
          <button
            type="button"
            onClick={() => setIsCreateModalOpen(true)}
            className="btn btn-cta"
            style={{ padding: '0.6rem 1.25rem', gap: '0.45rem', fontSize: '0.88rem' }}
          >
            <Plus size={18} />
            <span>{isAdmin ? 'Issue Purchase Order' : 'Create Purchase Order (Needs Admin Approval)'}</span>
          </button>
        ) : (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            padding: '0.5rem 0.9rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--bg-subtle-border)',
            color: 'var(--accent-text)',
            fontSize: '0.82rem',
            fontWeight: '600'
          }}>
            <Eye size={15} />
            <span>View-Only Mode (Sales)</span>
          </div>
        )}
      </div>

      {/* Admin Pending PO Approval Action Banner */}
      {isAdmin && pendingApprovalPosCount > 0 && (
        <div 
          className="glass-card" 
          style={{
            padding: '1.1rem 1.35rem',
            backgroundColor: 'var(--cta-bg)',
            border: '1.5px solid var(--cta-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            boxShadow: 'var(--shadow-md)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1.5px solid var(--cta-border)'
            }}>
              <AlertTriangle size={24} color="var(--cta-text)" />
            </div>
            <div>
              <strong style={{ color: 'var(--cta-text)', fontSize: '1.02rem', display: 'block' }}>
                Action Required: {pendingApprovalPosCount} Purchase Order{pendingApprovalPosCount > 1 ? 's' : ''} Awaiting Admin Approval
              </strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                These purchase orders are <strong>NOT added</strong> to the Purchase Orders module until approved. Click below to review and approve them.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('Pending Approval')}
            className="btn btn-warning"
            style={{ padding: '0.5rem 1.1rem', fontSize: '0.85rem', fontWeight: '800' }}
          >
            Review Approval Queue ({pendingApprovalPosCount}) →
          </button>
        </div>
      )}

      {/* Manager Informational Banner for Pending Orders */}
      {isManager && !isAdmin && pendingApprovalPosCount > 0 && (
        <div 
          className="glass-card" 
          style={{
            padding: '1rem 1.25rem',
            backgroundColor: 'var(--bg-subtle)',
            border: '1.5px solid var(--bg-subtle-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid var(--bg-subtle-border)'
            }}>
              <Clock size={22} color="var(--accent-text)" />
            </div>
            <div>
              <strong style={{ color: 'var(--accent-text)', fontSize: '0.98rem', display: 'block' }}>
                {pendingApprovalPosCount} Purchase Order{pendingApprovalPosCount > 1 ? 's' : ''} Submitted for Admin Approval
              </strong>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                Your submitted orders are awaiting Admin approval and will appear in the official Purchase Orders module once approved.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('Pending Approval')}
            className="btn btn-outline"
            style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', borderColor: 'var(--accent-border)', color: 'var(--accent-text)' }}
          >
            View Pending Submissions ({pendingApprovalPosCount}) →
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
        gap: '1rem'
      }}>
        <div className="glass-card" style={{ padding: '1.1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--status-info-bg)', color: 'var(--accent-text)' }}>
            <FileCheck size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600' }}>Active Issued POs</div>
            <div style={{ fontSize: '1.4rem', fontWeight: '900', color: 'var(--text-primary)' }}>{activePosCount} / {totalPosCount}</div>
            {expiredPosCount > 0 && (
              <div style={{ fontSize: '0.7rem', color: 'var(--status-danger-text)', fontWeight: '700' }}>⚠️ {expiredPosCount} Expired (Month-End)</div>
            )}
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1.1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--cta-bg)', color: 'var(--cta-text)' }}>
            <Layers size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600' }}>Total Ordered Volume</div>
            <div style={{ fontSize: '1.4rem', fontWeight: '900', color: 'var(--cta-text)' }}>{totalOrderedMT.toFixed(1)} MT</div>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1.1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--status-success-bg)', color: 'var(--status-success-text)' }}>
            <PackageCheck size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600' }}>Received Stock (MT)</div>
            <div style={{ fontSize: '1.4rem', fontWeight: '900', color: 'var(--status-success-text)' }}>{totalReceivedMT.toFixed(1)} MT</div>
          </div>
        </div>

        <div className="glass-card" style={{ padding: '1.1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ padding: '0.75rem', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--status-danger-bg)', color: 'var(--status-danger-text)' }}>
            <Scale size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: '600' }}>Pending Delivery (MT)</div>
            <div style={{ fontSize: '1.4rem', fontWeight: '900', color: 'var(--status-danger-text)' }}>{totalPendingMT.toFixed(1)} MT</div>
          </div>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-muted)', marginRight: '0.5rem' }}>
          Filter Status:
        </span>
        {[
          { id: 'All', label: 'All Approved POs', count: approvedOrders.length },
          { id: 'Issued', label: 'Issued', count: approvedOrders.filter(p => p.effectiveStatus === 'Issued').length },
          { id: 'Partially Received', label: 'Partially Received', count: approvedOrders.filter(p => p.effectiveStatus === 'Partially Received').length },
          { id: 'Completed', label: 'Completed', count: approvedOrders.filter(p => p.effectiveStatus === 'Completed').length },
          { id: 'Expired', label: 'Expired', count: approvedOrders.filter(p => p.effectiveStatus === 'Expired').length },
          { id: 'Cancelled', label: 'Cancelled', count: approvedOrders.filter(p => p.effectiveStatus === 'Cancelled').length },
        ].map(tab => {
          const isActive = statusFilter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`btn ${isActive ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.35rem 0.8rem', fontSize: '0.78rem', fontWeight: isActive ? '800' : 'normal' }}
            >
              {tab.label} ({tab.count})
            </button>
          );
        })}

        {/* Dedicated Pending Approval Queue Tab (Viewable by all roles) */}
        <button
          type="button"
          onClick={() => setStatusFilter('Pending Approval')}
          className={`btn ${statusFilter === 'Pending Approval' ? 'btn-warning' : 'btn-outline'}`}
          style={{ 
            padding: '0.35rem 0.85rem', 
            fontSize: '0.78rem', 
            fontWeight: '800',
            borderColor: statusFilter === 'Pending Approval' ? undefined : (pendingApprovalPosCount > 0 ? 'var(--cta-border)' : 'var(--border-color)'),
            color: statusFilter === 'Pending Approval' ? undefined : (pendingApprovalPosCount > 0 ? 'var(--cta-text)' : 'var(--text-secondary)'),
            backgroundColor: statusFilter === 'Pending Approval' ? undefined : (pendingApprovalPosCount > 0 ? 'var(--cta-bg)' : 'transparent'),
            display: 'flex',
            alignItems: 'center',
            gap: '0.35rem'
          }}
        >
          <Clock size={13} />
          <span>Pending Admin Approval ({pendingApprovalPosCount})</span>
        </button>
      </div>

      {/* Notice Banner when viewing Pending Approvals */}
      {statusFilter === 'Pending Approval' && (
        <div 
          className="glass-card" 
          style={{
            padding: '0.9rem 1.25rem',
            backgroundColor: 'var(--cta-bg)',
            border: '1.5px solid var(--cta-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.84rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <AlertTriangle size={18} color="var(--cta-text)" />
            <div>
              <strong style={{ color: 'var(--cta-text)', display: 'block' }}>
                Pending Admin Approval Queue ({pendingOrders.length})
              </strong>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                These orders are <strong>held in queue and NOT added to active Purchase Orders</strong> until Admin approval is granted.
              </span>
            </div>
          </div>
          {isAdmin && (
            <span style={{ fontSize: '0.78rem', color: 'var(--status-success-text)', fontWeight: '700' }}>
              ✓ Click "Approve &amp; Add to Purchase Orders" on any order below to issue it.
            </span>
          )}
        </div>
      )}

      {/* Purchase Orders List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {filteredOrders.length === 0 ? (
          <div className="glass-card" style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
            <FileCheck size={48} style={{ opacity: 0.3, marginBottom: '0.5rem' }} />
            <h4 style={{ fontSize: '1.1rem', fontWeight: '700' }}>No Purchase Orders found for "{statusFilter}" filter</h4>
            <p style={{ fontSize: '0.85rem' }}>Issue a new Purchase Order to start ordering raw materials from steel mills.</p>
          </div>
        ) : (
          filteredOrders.map(po => {
            const status = po.effectiveStatus;
            const isPendingApproval = po.status === 'Pending Approval' || po.approvalStatus === 'Pending Approval';
            const isCompleted = status === 'Completed';
            const isPartial = status === 'Partially Received';
            const isExpired = status === 'Expired';
            const isCancelled = status === 'Cancelled';
            const isIssued = status === 'Issued';

            const poTotalMT = (po.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
            const poRecMT = (po.items || []).reduce((s, i) => s + (parseFloat(i.receivedMT) || 0), 0);
            const poPendingMT = Math.max(0, parseFloat((poTotalMT - poRecMT).toFixed(3)));

            const expiryStr = po.expiryDate || getPOExpiryDate(po.issueDate, po.vendorName);
            const isExtended = isSpecialExtendedExpiryVendor(po.vendorName);

            return (
              <div 
                key={po.id}
                className="glass-card"
                style={{
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.1rem',
                  borderLeft: `4px solid ${
                    isPendingApproval ? 'var(--cta-primary)' : isCompleted ? 'var(--brand-green)' : isPartial ? 'var(--cta-primary)' : isExpired ? 'var(--status-danger-text)' : isCancelled ? 'var(--text-muted)' : 'var(--accent-primary)'
                  }`
                }}
              >
                {/* Header Row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: '1.15rem', fontWeight: '900', fontFamily: 'monospace', color: 'var(--accent-text)', margin: 0 }}>
                        {po.poNumber}
                      </h3>
                      
                      {isPendingApproval ? (
                        <span className="badge badge-warning" style={{ fontSize: '0.75rem', padding: '0.2rem 0.65rem', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                          <Clock size={12} />
                          <span>Pending Admin Approval (Not Added Yet)</span>
                        </span>
                      ) : (
                        <span className={`badge ${
                          isCompleted ? 'badge-success' : isPartial ? 'badge-warning' : isExpired ? 'badge-danger' : isCancelled ? 'badge-neutral' : 'badge-primary'
                        }`} style={{ fontSize: '0.75rem', padding: '0.2rem 0.6rem', fontWeight: '800' }}>
                          {status}
                        </span>
                      )}

                      {/* Expiry Badge */}
                      <span 
                        className={`badge ${isExtended ? 'badge-success' : 'badge-warning'}`} 
                        style={{ 
                          fontSize: '0.7rem', 
                          padding: '0.18rem 0.5rem', 
                          display: 'flex', 
                          alignItems: 'center', 
                          gap: '0.3rem', 
                          fontFamily: 'monospace' 
                        }}
                        title={isExtended ? 'Special Mill Validity: Expires on last day of next month (SAIL / JSW)' : 'Expires on last day of current month'}
                      >
                        <Clock size={12} />
                        {isExtended ? 'Next Month-End Expiry: ' : 'Month-End Expiry: '}{formatDate(expiryStr)}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.88rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.25rem' }}>
                      🏢 {po.vendorName}
                    </div>

                    {po.createdBy && isPendingApproval && (
                      <div style={{ fontSize: '0.76rem', color: 'var(--cta-text)', fontWeight: '700', marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Clock size={13} />
                        <span>Prepared by Purchase: <strong>{po.createdBy.name || 'Purchase'}</strong> • Submitted {formatDate(po.createdAt || po.issueDate)} • Requires Admin Approval</span>
                      </div>
                    )}
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '1.15rem', fontWeight: '900', color: 'var(--status-success-text)' }}>
                      ₹{(po.totalAmount || 0).toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Issued: {formatDate(po.issueDate)} • Delivery: <strong style={{ color: 'var(--cta-text)' }}>{formatDate(po.expectedDeliveryDate)}</strong>
                    </div>
                  </div>
                </div>

                {/* Details Banner */}
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                  <span>📍 Destination: <strong style={{ color: 'var(--text-primary)' }}>{po.deliveryLocation}</strong></span>
                  <span>💳 Payment Terms: <strong style={{ color: 'var(--text-primary)' }}>{po.paymentTerms}</strong></span>
                  <span>GSTIN: <strong style={{ fontFamily: 'monospace', color: 'var(--accent-text)' }}>{po.vendorGstin || 'N/A'}</strong></span>
                </div>

                {/* SIZE-WISE MATERIAL TRACKING TABLE FOR THIS PO */}
                <div style={{
                  padding: '0.85rem',
                  borderRadius: 'var(--radius-sm)',
                  backgroundColor: 'var(--bg-surface-muted)',
                  border: '1px solid var(--border-color)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <h4 style={{ fontSize: '0.82rem', fontWeight: '800', color: 'var(--accent-text)', margin: 0, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Scale size={15} color="var(--accent-text)" />
                      Size-Wise Material Tracking ({po.items?.length || 0} Size Specs)
                    </h4>

                    <div style={{ fontSize: '0.75rem', fontWeight: '800', fontFamily: 'monospace', display: 'flex', gap: '1rem' }}>
                      <span>Ordered: <strong style={{ color: 'var(--cta-text)' }}>{poTotalMT.toFixed(3)} MT</strong></span>
                      <span>Received: <strong style={{ color: 'var(--status-success-text)' }}>{poRecMT.toFixed(3)} MT</strong></span>
                      <span>Pending: <strong style={{ color: poPendingMT > 0 ? 'var(--status-danger-text)' : 'var(--status-success-text)' }}>{poPendingMT.toFixed(3)} MT</strong></span>
                    </div>
                  </div>

                  <div className="table-container" style={{ overflowX: 'auto' }}>
                    <table className="custom-table" style={{ width: '100%', fontSize: '0.78rem', textAlign: 'center', minWidth: '600px' }}>
                      <thead>
                        <tr style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-secondary)', fontWeight: '700' }}>
                          <th style={{ padding: '0.45rem', textAlign: 'center', width: '35px' }}>#</th>
                          <th style={{ padding: '0.45rem', textAlign: 'left' }}>Size Specification (Thk × W × L)</th>
                          <th style={{ padding: '0.45rem' }}>Quality & Grade</th>
                          <th style={{ padding: '0.45rem' }}>Ordered (MT)</th>
                          <th style={{ padding: '0.45rem', color: 'var(--status-success-text)' }}>Received (MT)</th>
                          <th style={{ padding: '0.45rem', color: 'var(--status-danger-text)' }}>Pending (MT)</th>
                          <th style={{ padding: '0.45rem' }}>Size Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(po.items || []).map((item, idx) => {
                          const ordQty = parseFloat(item.quantityMT) || 0;
                          const recQty = parseFloat(item.receivedMT) || 0;
                          const pendingQty = item.pendingMT !== undefined ? item.pendingMT : Math.max(0, parseFloat((ordQty - recQty).toFixed(3)));
                          const isItemFulfilled = recQty >= ordQty;
                          const isItemPartial = recQty > 0 && recQty < ordQty;

                          const sizeSpecStr = `${item.thickness || ''} × ${item.width || ''} ${item.length ? `× ${item.length}` : ''}`.trim();

                          return (
                            <tr key={idx} style={{ backgroundColor: idx % 2 === 0 ? 'transparent' : 'var(--bg-surface-muted)' }}>
                              <td style={{ padding: '0.45rem', fontWeight: '800' }}>{idx + 1}</td>
                              <td style={{ padding: '0.45rem', textAlign: 'left', fontWeight: '800', color: 'var(--text-primary)' }}>
                                {sizeSpecStr} ({item.name || item.category || 'Steel'})
                              </td>
                              <td style={{ padding: '0.45rem', textAlign: 'center' }}>
                                <div style={{ fontSize: '0.72rem', color: 'var(--accent-text)', fontWeight: '700' }}>
                                  {item.materialType || inferMaterialTypeFromGrade(item.grade, item.name)}
                                </div>
                                <strong style={{ color: 'var(--cta-text)' }}>
                                  {item.grade || 'IS 2062'}
                                </strong>
                              </td>
                              <td style={{ padding: '0.45rem', fontWeight: '800', color: 'var(--cta-text)', fontFamily: 'monospace' }}>
                                {ordQty.toFixed(3)} MT
                              </td>
                              <td style={{ padding: '0.45rem', fontWeight: '800', color: 'var(--status-success-text)', fontFamily: 'monospace' }}>
                                {recQty.toFixed(3)} MT
                              </td>
                              <td style={{ padding: '0.45rem', fontWeight: '800', color: pendingQty > 0 ? 'var(--status-danger-text)' : 'var(--status-success-text)', fontFamily: 'monospace' }}>
                                {pendingQty.toFixed(3)} MT
                              </td>
                              <td style={{ padding: '0.45rem' }}>
                                <span className={`badge ${
                                  isItemFulfilled ? 'badge-success' : isItemPartial ? 'badge-warning' : 'badge-danger'
                                }`} style={{ fontSize: '0.68rem', padding: '0.15rem 0.45rem', fontWeight: '800' }}>
                                  {isItemFulfilled ? '🟢 Fulfilled' : isItemPartial ? '🟡 Partial' : '🔴 Pending Delivery'}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Status Bar & Action Buttons */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', paddingTop: '0.2rem' }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span>Overall Delivery:</span>
                    <div style={{ width: '120px', height: '8px', backgroundColor: 'var(--bg-surface-elevated)', border: '1px solid var(--border-color)', borderRadius: '4px', overflow: 'hidden' }}>
                      <div style={{
                        width: `${poTotalMT > 0 ? Math.min(100, Math.round((poRecMT / poTotalMT) * 100)) : 0}%`,
                        height: '100%',
                        backgroundColor: isCompleted ? 'var(--brand-green)' : isExpired ? 'var(--status-danger-text)' : 'var(--cta-primary)',
                        transition: 'width 0.3s ease'
                      }} />
                    </div>
                    <strong style={{ color: isCompleted ? 'var(--status-success-text)' : isExpired ? 'var(--status-danger-text)' : 'var(--cta-text)' }}>
                      {poRecMT.toFixed(3)} / {poTotalMT.toFixed(3)} MT ({poTotalMT > 0 ? Math.round((poRecMT / poTotalMT) * 100) : 0}%)
                    </strong>
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                    {/* Admin Approval Buttons for POs pending approval */}
                    {isAdmin && isPendingApproval && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApprovePo(po)}
                          className="btn btn-success"
                          style={{ padding: '0.4rem 0.95rem', fontSize: '0.8rem', gap: '0.4rem', fontWeight: '800' }}
                          title="Approve Purchase Order and add to official Purchase Orders module"
                        >
                          <CheckCircle2 size={15} />
                          <span>Approve &amp; Add to Purchase Orders</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRejectPo(po)}
                          className="btn btn-outline"
                          style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem', color: 'var(--status-danger-text)', borderColor: 'var(--status-danger-border)' }}
                          title="Reject Purchase Order"
                        >
                          <XCircle size={15} />
                          <span>Reject</span>
                        </button>
                      </>
                    )}

                    {/* Manager Status Tag for Unapproved POs */}
                    {!isAdmin && isPendingApproval && (
                      <div style={{
                        padding: '0.35rem 0.75rem',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor: 'var(--cta-bg)',
                        border: '1px solid var(--cta-border)',
                        color: 'var(--cta-text)',
                        fontSize: '0.76rem',
                        fontWeight: '700',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem'
                      }}>
                        <Clock size={13} />
                        <span>Awaiting Admin Approval (Will be added once approved)</span>
                      </div>
                    )}

                    {/* Download PDF - Viewable by all roles (only for approved orders) */}
                    {!isPendingApproval && (
                      <button
                        type="button"
                        onClick={() => handleDownloadPdf(po)}
                        className="btn btn-outline"
                        style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem', gap: '0.35rem', borderColor: 'var(--accent-border)', color: 'var(--accent-text)' }}
                        title="Download Official Purchase Order PDF"
                      >
                        <Download size={14} />
                        <span>PO PDF</span>
                      </button>
                    )}

                    {/* Inward Stock Action (Admin & Purchase; Purchase entries require Admin approval) */}
                    {(isAdmin || canReceivePOStock) && !isPendingApproval && !isCompleted && !isCancelled && !isExpired && (
                      <button
                        type="button"
                        onClick={() => setReceivingPo(po)}
                        className={`btn ${isAdmin ? 'btn-success' : 'btn-warning'}`}
                        style={{
                          padding: '0.35rem 0.85rem',
                          fontSize: '0.78rem',
                          gap: '0.35rem'
                        }}
                        title={isAdmin ? 'Inward received steel coils directly into active inventory on a size basis' : 'Submit PO inward stock for Admin approval'}
                      >
                        <PackageCheck size={14} />
                        <span>{isAdmin ? 'Inward Stock' : 'Inward Stock (Needs Approval)'}</span>
                      </button>
                    )}

                    {/* Admin Actions: Cancel, Delete */}
                    {isAdmin && (
                      <>

                        {/* Cancel PO */}
                        {!isCompleted && !isCancelled && (
                          <button
                            type="button"
                            onClick={() => handleCancelPo(po)}
                            className="btn btn-outline"
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', color: 'var(--status-danger-text)', borderColor: 'var(--status-danger-border)' }}
                            title="Cancel Purchase Order"
                          >
                            <XCircle size={14} />
                            <span>Cancel</span>
                          </button>
                        )}

                        {/* Delete PO */}
                        <button
                          type="button"
                          onClick={() => handleDeletePo(po)}
                          className="btn btn-outline"
                          style={{ padding: '0.35rem 0.55rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}
                          title="Delete Record"
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                </div>

              </div>
            );
          })
        )}
      </div>

      {/* Issue Purchase Order Modal */}
      {isCreateModalOpen && (
        <CreatePurchaseOrderModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
        />
      )}

      {/* Receive Stock Modal */}
      {receivingPo && (
        <ReceivePOStockModal
          isOpen={Boolean(receivingPo)}
          onClose={() => setReceivingPo(null)}
          purchaseOrder={receivingPo}
        />
      )}
    </div>
  );
};
