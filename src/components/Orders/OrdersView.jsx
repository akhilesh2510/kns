import React, { useState } from 'react';
import { useOrders, ORDER_STATUSES } from '../../context/OrderContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { useDialog } from '../../context/DialogContext';
import { formatCurrency, formatDate, getOrderLineItemSKU } from '../../utils/formatters';
import { CreateOrderModal } from './CreateOrderModal';
import { OrderQRCodeModal } from './OrderQRCodeModal';
import { DeliveryOrderModal } from './DeliveryOrderModal';
import { DispatchNotificationBanner } from '../Notifications/DispatchNotificationBanner';
import { generateDeliveryOrderPDF } from '../../utils/pdfGenerator';
import { 
  Plus, 
  FileText, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle,
  Clock,
  PackageCheck,
  QrCode,
  Truck,
  Download,
  Edit3,
  Scissors,
  Trash2,
  Printer,
  Eye,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';
import { SalesOrderPrintModal } from './SalesOrderPrintModal';
import { AssignCustomerNumberModal } from './AssignCustomerNumberModal';

export const OrdersView = ({ onNavigateToPlanning }) => {
  const { 
    orders, 
    createOrder, 
    updateOrder, 
    deleteOrder, 
    flagOrderDispatched, 
    updateOrderStatus, 
    approveOrder,
    rejectOrder,
    checkMaterialAvailability,
    getOrderItemsSummary,
    checkOrderItemStatus
  } = useOrders();
  const { currentUser, isAdmin, isPurchase, isSales, canInputOrders, canCreateDeliveryOrder, showAccessRestricted } = useAuth();
  const { showToast } = useDb();
  const { confirm, prompt } = useDialog();

  const [statusFilter, setStatusFilter] = useState('All');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [selectedQrOrder, setSelectedQrOrder] = useState(null);
  const [selectedDoOrder, setSelectedDoOrder] = useState(null);
  const [selectedPrintOrder, setSelectedPrintOrder] = useState(null);
  const [selectedAssignCustOrder, setSelectedAssignCustOrder] = useState(null);

  // Role-Based Permissions
  // Admin: everything; Sales: create Sale Orders (Admin approval) + Delivery Orders; Purchase: Production Plans (Admin approval)
  // Both Sales & Purchase have full view access to everything.
  const canCreate = canInputOrders;
  const canCreateDO = isAdmin || canCreateDeliveryOrder;
  const canPlanFromOrder = isAdmin || isPurchase;
  const canUpdateStatus = isAdmin;

  const getEffectiveOrderStatus = (order) => {
    if (order.status === 'Pending Approval') return 'Pending Approval';
    if (order.status === 'Completed' || order.status === 'Delivered') return 'Completed';
    if (order.status === 'Partially Dispatched') return 'Partially Dispatched';
    if (order.status === 'Cancelled') return 'Cancelled';
    if (order.readyForDO || order.produced) return 'Ready for Dispatch';

    const summary = getOrderItemsSummary ? getOrderItemsSummary(order) : null;
    if (summary) {
      if (summary.allReady) return 'Ready for Dispatch';
      if (summary.hasProcessing || order.status === 'Processing' || order.status === 'In Production' || order.sentToProduction) {
        return 'Processing';
      }
      return 'Pending';
    }

    const { isFullyAvailable } = checkMaterialAvailability(order.items);
    if (!isFullyAvailable && order.status === 'Ready for Dispatch') {
      return 'Pending';
    }
    return order.status || 'Pending';
  };

  const pendingApprovalOrders = orders.filter(o => o.status === 'Pending Approval');
  const pendingApprovalCount = pendingApprovalOrders.length;

  const filteredOrders = orders.filter(order => {
    if (statusFilter === 'All') return true;
    if (statusFilter === 'Pending Approval') {
      return getEffectiveOrderStatus(order) === 'Pending Approval';
    }
    if (statusFilter === 'Pending') {
      const eff = getEffectiveOrderStatus(order);
      const summary = getOrderItemsSummary ? getOrderItemsSummary(order) : null;
      return eff === 'Pending' || (order.status === 'Partially Dispatched' && (summary?.pendingCount > 0 || summary?.hasPending));
    }
    return getEffectiveOrderStatus(order) === statusFilter;
  });

  const handleApproveOrder = async (order) => {
    const orderTotalQty = (order.items || []).reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);
    const specs = (order.items || []).map(i => ({
      spec: `${i.thickness || ''} × ${i.width || ''} ${i.length ? `× ${i.length}` : ''} (${i.grade || i.materialType || i.orderType || 'Steel'})`.trim(),
      quantity: `${parseFloat(i.quantity || 0).toFixed(3)} ${i.orderType === 'Sheets' && i.sheetPcs ? `MT (${i.sheetPcs} Pcs)` : 'MT'}`
    }));

    const isConfirmed = await confirm({
      title: 'Approve & Release Customer Order',
      message: 'Review order specifications below before releasing for production planning, material checks, and dispatch:',
      details: [
        { label: 'Order Reference', value: order.id, highlight: true },
        { label: 'Customer Name', value: order.customerName, bold: true },
        { label: 'Total Ordered', value: `${orderTotalQty.toFixed(3)} MT`, color: 'var(--cta-text)' },
        { label: 'Order Value', value: order.totalAmount ? `₹${parseFloat(order.totalAmount).toLocaleString('en-IN')}` : 'N/A', color: 'var(--status-success-text)' },
        { label: 'Delivery Terms', value: order.deliveryTerms || order.paymentTerms || 'Standard Terms' },
        { label: 'Sales Rep', value: order.createdBy?.name ? `${order.createdBy.name} (${order.createdBy.role})` : 'Sales Department' }
      ],
      itemsSummary: specs.length > 0 ? specs : null,
      confirmText: 'Approve & Release Order',
      variant: 'success'
    });
    if (isConfirmed) {
      const res = await approveOrder(order.id, 'Approved by Admin', currentUser);
      if (res && res.success) {
        showToast({
          type: 'insert',
          title: 'Order Approved',
          message: `Order ${order.id} approved by Admin and released into the Order Module.`
        });
      } else {
        showToast({
          type: 'error',
          title: 'Approval Failed',
          message: res?.message || `Could not approve Order ${order.id}. Please try again.`
        });
      }
    }
  };

  const handleRejectOrder = async (order) => {
    const orderTotalQty = (order.items || []).reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);
    const reason = await prompt({
      title: 'Reject Customer Order',
      message: `Please specify the reason for rejecting Order ${order.id}:`,
      details: [
        { label: 'Order Reference', value: order.id, highlight: true },
        { label: 'Customer', value: order.customerName },
        { label: 'Quantity', value: `${orderTotalQty.toFixed(3)} MT` }
      ],
      defaultValue: 'Specifications or commercial terms not approved by Admin',
      placeholder: 'Enter rejection reason...',
      confirmText: 'Reject Order',
      variant: 'danger'
    });
    if (reason !== null) {
      const res = await rejectOrder(order.id, reason, currentUser);
      if (res && res.success) {
        showToast({
          type: 'error',
          title: 'Order Rejected',
          message: `Order ${order.id} has been rejected by Admin.`
        });
      } else {
        showToast({
          type: 'error',
          title: 'Rejection Failed',
          message: res?.message || `Could not reject Order ${order.id}. Please try again.`
        });
      }
    }
  };

  const handleSendToProduction = async (order) => {
    if (!canPlanFromOrder) {
      showAccessRestricted('Access Restricted: Only Purchase and Administrators can add orders to Production Planning.');
      return;
    }
    // 1. Identify all order sizes/items that require production (all undispatched items with remaining quantity)
    const pendingItems = (order.items || []).map((item, idx) => {
      const itemStatus = checkOrderItemStatus ? checkOrderItemStatus(item, order) : {};
      const totalQty = parseFloat(item.quantity) || 0;
      const dispatchedQty = parseFloat(item.dispatchedQty) || 0;
      const remainingQty = Math.max(0, parseFloat((totalQty - dispatchedQty).toFixed(3)));
      // Use shortageMT if available and positive, otherwise the remaining undispatched quantity
      const pendingQty = (itemStatus.shortageMT !== undefined && itemStatus.shortageMT > 0)
        ? itemStatus.shortageMT 
        : remainingQty;

      const itemSKU = getOrderLineItemSKU(item);

      return {
        ...item,
        originalIndex: idx,
        sku: itemSKU,
        pendingQuantity: pendingQty > 0 ? pendingQty : remainingQty,
        remainingQty,
        itemStatus
      };
    }).filter(i => {
      // Keep all sizes that have remaining quantity to produce/fulfill (not yet fully dispatched)
      return i.remainingQty > 0;
    });

    if (pendingItems.length === 0) {
      showToast({
        type: 'info',
        title: 'Order Completed',
        message: `All items in Order ${order.id} are already completely dispatched and fulfilled!`
      });
      return;
    }

    const defaultCommand = `CMD-ORD-${order.id}`;
    const commandInput = await prompt({
      title: 'Production Directive Required',
      message: `Please enter the specific Production Command / Directive for Order ${order.id}:`,
      defaultValue: defaultCommand,
      placeholder: 'Enter command...',
      confirmText: 'Proceed to Planning',
      variant: 'primary'
    });

    if (!commandInput || !commandInput.trim()) {
      showToast({
        type: 'error',
        title: 'Action Cancelled',
        message: 'No production can be planned without specifying a production command.'
      });
      return;
    }

    const commandStr = commandInput.trim();

    const firstPending = pendingItems[0];
    const totalPendingMT = pendingItems.reduce((sum, i) => sum + (parseFloat(i.pendingQuantity) || 0), 0);

    const productionPayload = {
      command: commandStr,
      orderId: order.id,
      customerName: order.customerName,
      orderType: firstPending.orderType || 'Sheets',
      sku: firstPending.sku,
      thickness: firstPending.thickness || '2.0mm',
      width: firstPending.width || '1250mm',
      length: firstPending.length || '2500mm',
      grade: firstPending.grade || 'IS 2062 E250BR',
      quantityMT: parseFloat(totalPendingMT.toFixed(3)),
      items: pendingItems,
      totalPendingItems: pendingItems.length
    };
    localStorage.setItem('pending_production_order', JSON.stringify(productionPayload));
    showToast({
      type: 'info',
      title: 'Planning Ready',
      message: `Opened Production Planning for Order ${order.id} under Command "${commandStr}".`
    });
    if (onNavigateToPlanning) {
      onNavigateToPlanning();
    }
  };

  const handleMarkReadyForDO = async (order) => {
    if (!isAdmin) {
      showAccessRestricted('Access Restricted: Only Administrators can mark orders Ready for Delivery Order (DO).');
      return;
    }
    const isConfirmed = await confirm({
      title: 'Ready for Delivery Order',
      message: `Is Order ${order.id} for "${order.customerName}" produced & ready for Delivery Order (DO)?`,
      confirmText: 'Mark Ready',
      variant: 'success'
    });
    if (isConfirmed) {
      order.readyForDO = true;
      updateOrderStatus(order.id, 'Ready for Dispatch');
      showToast({
        type: 'update',
        title: 'Ready for DO',
        message: `Order ${order.id} marked Ready for Delivery Order. Dispatch options unlocked.`
      });
    }
  };

  const handleDeleteOrder = async (order) => {
    const isConfirmed = await confirm({
      title: 'Delete Customer Order',
      message: `Are you sure you want to delete Order ${order.id} for "${order.customerName}"?`,
      confirmText: 'Delete Order',
      variant: 'danger'
    });
    if (isConfirmed) {
      deleteOrder(order.id);
    }
  };

  const handleOpenDispatchModal = (order) => {
    if (!canCreateDO) {
      showAccessRestricted('Access Restricted: Only Sales executives and Administrators can create Delivery Orders (DO).');
      return;
    }
    setSelectedDoOrder(order);
  };

  const handleConfirmDispatchAndComplete = (orderId, vehicleDetails, consignmentItems) => {
    const result = flagOrderDispatched(orderId, vehicleDetails, consignmentItems);
    showToast({
      type: result.success ? 'update' : 'error',
      collection: 'orders',
      title: result.success ? 'Dispatch Confirmed' : 'Dispatch Failed',
      message: result.message
    });
  };

  const totalRevenue = orders.reduce((sum, o) => {
    if (o.status === 'Completed') return sum + (o.totalAmount || 0);
    const dispVal = (o.dispatches || []).reduce((dSum, d) => dSum + (d.consignmentTotalValue || 0), 0);
    return sum + dispVal;
  }, 0);
  const pendingCount = orders.filter(o => {
    const st = getEffectiveOrderStatus(o);
    return st === 'Pending' || st === 'Processing';
  }).length;
  const readyCount = orders.filter(o => getEffectiveOrderStatus(o) === 'Ready for Dispatch').length;
  const partialCount = orders.filter(o => getEffectiveOrderStatus(o) === 'Partially Dispatched').length;
  const dispatchedCount = orders.filter(o => {
    const st = getEffectiveOrderStatus(o);
    return st === 'Dispatched' || st === 'Completed';
  }).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Admin Pending Orders Approval Banner */}
      {isAdmin && pendingApprovalCount > 0 && (
        <div 
          className="glass-card" 
          style={{
            padding: '1rem 1.35rem',
            backgroundColor: 'var(--cta-bg)',
            borderColor: 'var(--cta-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.85rem',
            boxShadow: 'var(--shadow-md)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-secondary)',
              border: '1px solid var(--cta-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <AlertCircle size={22} color="var(--cta-text)" />
            </div>
            <div>
              <div style={{ fontSize: '0.96rem', fontWeight: '800', color: 'var(--cta-text)' }}>
                Action Required: {pendingApprovalCount} Order{pendingApprovalCount > 1 ? 's' : ''} Awaiting Admin Approval
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Sale orders submitted by Sales require your approval before being processed in the Order Module (Production Planning &amp; DO).
              </div>
            </div>
          </div>
          <button
            onClick={() => setStatusFilter('Pending Approval')}
            className="btn btn-warning"
            style={{ padding: '0.5rem 1rem', fontSize: '0.82rem', fontWeight: '800' }}
          >
            Review Pending Orders ({pendingApprovalCount}) →
          </button>
        </div>
      )}

      {/* Sales Awaiting Approval Notice */}
      {isSales && !isAdmin && pendingApprovalCount > 0 && (
        <div 
          className="glass-card" 
          style={{
            padding: '0.85rem 1.15rem',
            backgroundColor: 'var(--cta-bg)',
            borderColor: 'var(--cta-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Clock size={18} color="var(--cta-text)" />
            <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>
              You have <strong>{pendingApprovalCount} sale order{pendingApprovalCount > 1 ? 's' : ''}</strong> currently submitted and awaiting Admin review &amp; approval.
            </div>
          </div>
          <button
            onClick={() => setStatusFilter('Pending Approval')}
            className="btn btn-outline"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.76rem', color: 'var(--cta-text)', borderColor: 'var(--cta-border)' }}
          >
            View Submitted Orders →
          </button>
        </div>
      )}

      {/* Role Permissions Info Banner */}
      {!isAdmin && (
        <div 
          className="glass-card" 
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--bg-subtle-border)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem'
          }}
        >
          <Eye size={18} color="var(--accent-text)" />
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            {isSales
              ? <><strong>Sales Access Mode:</strong> You can create Sale Orders (routed to Admin for approval), create Delivery Orders (DO), and view everything across all modules.</>
              : <><strong>Purchase View &amp; Production Mode:</strong> You have full view access to all orders, financials, SO previews, and QR passes, plus <strong>Add Production</strong> for approved orders (creating Sale Orders &amp; DOs is reserved for Sales &amp; Admin).</>
            }
          </div>
        </div>
      )}

      {/* Ready for Dispatch Notification Banner */}
      <DispatchNotificationBanner onOpenDispatchModal={handleOpenDispatchModal} />

      {/* Top Header & KPI Summary Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <PackageCheck color="var(--accent-primary)" size={24} />
              <span>Steel Dealer Orders &amp; Dispatch Pipeline</span>
            </h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Manage Customer Orders, Direct Production Planning, Delivery Orders (DO), &amp; QR Gate Passes
            </p>
          </div>

          {canCreate ? (
            <button 
              onClick={() => {
                setEditingOrder(null);
                setIsCreateModalOpen(true);
              }} 
              className="btn btn-cta"
              style={{
                padding: '0.6rem 1.25rem',
                fontSize: '0.88rem',
                fontWeight: '800',
                borderRadius: 'var(--radius-md)'
              }}
            >
              <Plus size={18} />
              <span>{!isAdmin ? 'Create Sale Order (Needs Admin Approval)' : 'Create New Order'}</span>
            </button>
          ) : (
            <div 
              className="badge badge-info" 
              style={{ 
                padding: '0.55rem 1rem', 
                fontSize: '0.8rem', 
                display: 'inline-flex', 
                alignItems: 'center', 
                gap: '0.45rem'
              }}
            >
              <Eye size={15} color="var(--accent-text)" />
              <span>Purchase: View Orders &amp; Plan Production</span>
            </div>
          )}
        </div>

        {/* KPI Summary Grid */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem'
        }}>
          {pendingApprovalCount > 0 && (
            <div 
              onClick={() => setStatusFilter('Pending Approval')}
              className="glass-card" 
              style={{ 
                padding: '1rem 1.2rem', 
                borderLeft: '4px solid var(--cta-primary)', 
                cursor: 'pointer',
                backgroundColor: 'var(--cta-bg)'
              }}
            >
              <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--cta-text)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={13} />
                <span>Pending Approval</span>
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--cta-text)', marginTop: '0.2rem' }}>
                {pendingApprovalCount} <span style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Orders</span>
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--cta-text)', fontWeight: '700', marginTop: '0.15rem' }}>
                {isAdmin ? 'Action Required: Needs Review' : 'Awaiting Admin Approval'}
              </div>
            </div>
          )}

          <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Total Pipeline Volume
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
              {orders.length} <span style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Orders</span>
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--accent-text)', fontWeight: '700', marginTop: '0.15rem' }}>
              {`${formatCurrency(totalRevenue)} Gross`}
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--cta-primary)' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Production Backlog
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--cta-text)', marginTop: '0.2rem' }}>
              {pendingCount} <span style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Pending / Processing</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
              Ready for Cutting / Slitting
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--accent-primary)' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Ready for Dispatch
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--accent-text)', marginTop: '0.2rem' }}>
              {readyCount} <span style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Orders Ready</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
              Stock Available in Yard
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--cta-primary)' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Partially Dispatched
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--cta-text)', marginTop: '0.2rem' }}>
              {partialCount} <span style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-secondary)' }}>In Progress</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
              Consignments En Route
            </div>
          </div>

          <div className="glass-card" style={{ padding: '1rem 1.2rem', borderLeft: '4px solid var(--brand-green)' }}>
            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Dispatched &amp; Completed
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: '800', color: 'var(--status-success-text)', marginTop: '0.2rem' }}>
              {dispatchedCount} <span style={{ fontSize: '0.82rem', fontWeight: '600', color: 'var(--text-secondary)' }}>Dispatched</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--status-success-text)', fontWeight: '700', marginTop: '0.15rem' }}>
              100% Fulfilled Orders
            </div>
          </div>
        </div>
      </div>

      {/* Pipeline Status Filter Tabs */}
      <div 
        className="glass-card" 
        style={{
          padding: '0.5rem 0.6rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.4rem',
          flexWrap: 'wrap',
          width: '100%',
          backgroundColor: 'var(--bg-secondary)'
        }}
      >
        <button
          onClick={() => setStatusFilter('All')}
          className={`btn ${statusFilter === 'All' ? 'btn-primary' : 'btn-outline'}`}
          style={{
            fontSize: '0.78rem',
            padding: '0.4rem 0.8rem',
            flex: '1 1 auto',
            justifyContent: 'center',
            fontWeight: '700',
            borderRadius: 'var(--radius-sm)'
          }}
        >
          All ({orders.length})
        </button>

        {ORDER_STATUSES.map(status => {
          const count = orders.filter(o => getEffectiveOrderStatus(o) === status).length;
          const isActive = statusFilter === status;
          return (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`btn ${isActive ? 'btn-primary' : 'btn-outline'}`}
              style={{
                fontSize: '0.78rem',
                padding: '0.4rem 0.8rem',
                flex: '1 1 auto',
                justifyContent: 'center',
                fontWeight: '700',
                borderRadius: 'var(--radius-sm)'
              }}
            >
              {status} ({count})
            </button>
          );
        })}
      </div>

      {/* Orders Table with Sideways Horizontal Scroll */}
      <div className="glass-card table-container" style={{ borderRadius: 'var(--radius-md)', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
        <table className="custom-table" style={{ minWidth: '1080px' }}>
          <thead>
            <tr>
              <th style={{ width: '130px' }}>Order ID &amp; Date</th>
              <th style={{ minWidth: '180px' }}>Customer / Dealer</th>
              <th style={{ minWidth: '220px' }}>Specifications &amp; Qty</th>
              <th style={{ width: '130px' }}>Total Amount</th>
              <th style={{ width: '160px' }}>Credit &amp; Due Date</th>
              <th style={{ width: '150px' }}>Status</th>
              <th style={{ textAlign: 'right', minWidth: '240px' }}>Actions &amp; Workflow</th>
            </tr>
          </thead>
          <tbody>
            {filteredOrders.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--text-muted)' }}>
                  No orders found under status tab "{statusFilter}"
                </td>
              </tr>
            ) : (
              filteredOrders.map(order => {
                const { isFullyAvailable, missingItems } = checkMaterialAvailability(order.items);
                const itemsSummary = getOrderItemsSummary ? getOrderItemsSummary(order) : { readyCount: 0, pendingCount: 0, processingCount: 0, totalItems: order.items?.length || 0, itemDetails: order.items || [] };
                const { readyCount, pendingCount, processingCount, totalItems, itemDetails } = itemsSummary;
                const isDispatched = order.status === 'Completed' || order.status === 'Delivered';
                const isPartiallyDispatched = order.status === 'Partially Dispatched';
                const isCancelled = order.status === 'Cancelled';
                const effectiveStatus = getEffectiveOrderStatus(order);
                const isReady = effectiveStatus === 'Ready for Dispatch';
                const creditDays = (order.creditPeriodDays !== undefined && order.creditPeriodDays !== null && !isNaN(parseInt(order.creditPeriodDays))) 
                  ? parseInt(order.creditPeriodDays) 
                  : 30;

                return (
                  <tr key={order.id} style={{ transition: 'background 0.15s ease' }}>
                    {/* Order ID & Date */}
                    <td>
                      <div 
                        onClick={() => setSelectedPrintOrder(order)}
                        title="Click to preview & print official Sales Order"
                        style={{ 
                          fontWeight: '800', 
                          fontFamily: 'monospace', 
                          color: 'var(--accent-text)', 
                          fontSize: '0.85rem',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.15rem 0.35rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: 'var(--bg-subtle)',
                          border: '1px solid var(--bg-subtle-border)',
                          transition: 'all 0.15s ease'
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = 'var(--bg-subtle-hover)';
                          e.currentTarget.style.borderColor = 'var(--accent-primary)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
                          e.currentTarget.style.borderColor = 'var(--bg-subtle-border)';
                        }}
                      >
                        <span>{order.id}</span>
                        <Printer size={12} color="var(--accent-text)" />
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        {formatDate(order.createdAt)}
                      </div>
                    </td>

                    {/* Customer */}
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: '700', color: 'var(--text-primary)', fontSize: '0.88rem' }}>
                          {order.customerName}
                        </span>
                        {order.customerNumber ? (
                          <span 
                            onClick={isAdmin ? () => setSelectedAssignCustOrder(order) : undefined}
                            title={isAdmin ? 'Click to view or edit customer code / details' : 'Customer Code'}
                            className="badge badge-info" 
                            style={{ fontSize: '0.68rem', padding: '0.1rem 0.4rem', cursor: isAdmin ? 'pointer' : 'default', fontFamily: 'monospace' }}
                          >
                            {order.customerNumber}
                          </span>
                        ) : isAdmin && (
                          <button
                            type="button"
                            onClick={() => setSelectedAssignCustOrder(order)}
                            title="Assign customer code, GST and registered address"
                            className="badge"
                            style={{
                              fontSize: '0.66rem',
                              padding: '0.1rem 0.4rem',
                              cursor: 'pointer',
                              backgroundColor: 'var(--cta-bg)',
                              color: 'var(--cta-text)',
                              border: '1px dashed var(--cta-border)',
                              fontWeight: '700'
                            }}
                          >
                            + Assign Cust No
                          </button>
                        )}
                      </div>
                      {order.gstNumber && (
                        <div style={{ fontSize: '0.7rem', color: 'var(--accent-text)', fontFamily: 'monospace', marginTop: '0.1rem' }}>
                          GST: {order.gstNumber}
                        </div>
                      )}
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                        📍 {(order.shippingAddress || 'Plant Dispatch').slice(0, 30)}...
                      </div>
                    </td>

                    {/* Order Items & Types & Item-Level Status Breakdown */}
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        {/* ITEM-LEVEL READINESS SUMMARY HEADER */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.28rem 0.5rem',
                          backgroundColor: 'var(--bg-surface-elevated)',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: '0.72rem',
                          border: '1px solid var(--border-color)',
                          flexWrap: 'wrap',
                          gap: '0.35rem'
                        }}>
                          <span style={{ fontWeight: '800', color: 'var(--text-secondary)' }}>
                            {totalItems} Item{totalItems > 1 ? 's' : ''}:
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                            <span style={{
                              fontSize: '0.66rem',
                              fontWeight: '800',
                              padding: '0.1rem 0.45rem',
                              borderRadius: 'var(--radius-sm)',
                              backgroundColor: readyCount > 0 ? 'var(--status-success-bg)' : 'var(--bg-surface-muted)',
                              color: readyCount > 0 ? 'var(--status-success-text)' : 'var(--text-muted)',
                              border: `1px solid ${readyCount > 0 ? 'var(--status-success-border)' : 'var(--border-color)'}`
                            }}>
                              ✓ {readyCount} Ready
                            </span>

                            {processingCount > 0 && (
                              <span style={{
                                fontSize: '0.66rem',
                                fontWeight: '800',
                                padding: '0.1rem 0.45rem',
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: 'var(--status-info-bg)',
                                color: 'var(--status-info-text)',
                                border: '1px solid var(--status-info-border)'
                              }}>
                                ⚙️ {processingCount} Processing
                              </span>
                            )}

                            {pendingCount > 0 && (
                              <span style={{
                                fontSize: '0.66rem',
                                fontWeight: '800',
                                padding: '0.1rem 0.45rem',
                                borderRadius: 'var(--radius-sm)',
                                backgroundColor: 'var(--cta-bg)',
                                color: 'var(--cta-text)',
                                border: '1px solid var(--cta-border)'
                              }}>
                                ⏳ {pendingCount} Pending
                              </span>
                            )}
                          </div>
                        </div>

                        {/* EACH ITEM CARD WITH ITEM LEVEL STATUS BADGE */}
                        {itemDetails.map((i, index) => {
                          const type = i.orderType || 'Coils';
                          const itemSKU = i.sku && i.sku !== 'N/A' ? i.sku : getOrderLineItemSKU(i);
                          const spec = type === 'Sheets' 
                            ? `${i.thickness || '1.2mm'}x${i.width || '1250mm'}x${i.length || '2500mm'}`
                            : type === 'Slit Coils'
                            ? `${i.thickness || '2.5mm'}x${i.width || '150mm'}`
                            : i.coilNo || itemSKU;

                          const badgeBg = type === 'Sheets' 
                            ? 'var(--status-info-bg)' 
                            : type === 'Slit Coils' 
                            ? 'var(--cta-bg)' 
                            : 'var(--bg-subtle)';
                          
                          const badgeColor = type === 'Sheets' ? 'var(--status-info-text)' : type === 'Slit Coils' ? 'var(--cta-text)' : 'var(--accent-text)';
                          const badgeBorder = type === 'Sheets' ? 'var(--status-info-border)' : type === 'Slit Coils' ? 'var(--cta-border)' : 'var(--bg-subtle-border)';

                          const totalQty = parseFloat(i.quantity) || 0;
                          const dispatchedQty = parseFloat(i.dispatchedQty) || 0;
                          const remainingQty = Math.max(0, parseFloat((totalQty - dispatchedQty).toFixed(3)));
                          const itemStatus = i.itemStatus || {};

                          return (
                            <div key={index} style={{ 
                              fontSize: '0.78rem', 
                              display: 'flex', 
                              flexDirection: 'column', 
                              gap: '0.2rem',
                              padding: '0.35rem 0.5rem',
                              backgroundColor: 'var(--bg-surface-muted)',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--border-color)'
                            }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  <span style={{ 
                                    fontSize: '0.62rem', 
                                    padding: '0.12rem 0.45rem', 
                                    borderRadius: 'var(--radius-sm)',
                                    backgroundColor: badgeBg,
                                    color: badgeColor,
                                    border: `1px solid ${badgeBorder}`,
                                    fontWeight: '800'
                                  }}>
                                    {type}
                                  </span>
                                  <strong style={{ color: 'var(--text-primary)' }}>{i.quantity} MT</strong>
                                  <span style={{ fontFamily: 'monospace', color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                                    ({spec})
                                  </span>
                                  <span style={{
                                    fontSize: '0.63rem',
                                    fontFamily: 'monospace',
                                    padding: '0.08rem 0.35rem',
                                    borderRadius: 'var(--radius-sm)',
                                    backgroundColor: 'var(--bg-subtle)',
                                    color: 'var(--accent-text)',
                                    border: '1px solid var(--bg-subtle-border)',
                                    fontWeight: '700'
                                  }}>
                                    SKU: {itemSKU}
                                  </span>
                                </div>

                                {/* Item-Level Status Badge: Pending | Under Processing | Ready for Dispatch | Dispatched */}
                                <span style={{
                                  fontSize: '0.64rem',
                                  fontWeight: '800',
                                  padding: '0.12rem 0.45rem',
                                  borderRadius: 'var(--radius-sm)',
                                  backgroundColor: itemStatus.status === 'Ready for Dispatch' 
                                    ? 'var(--status-success-bg)' 
                                    : itemStatus.status === 'Under Processing'
                                    ? 'var(--status-info-bg)'
                                    : itemStatus.status === 'Dispatched'
                                    ? 'var(--status-success-bg)'
                                    : 'var(--cta-bg)',
                                  color: itemStatus.status === 'Ready for Dispatch' 
                                    ? 'var(--status-success-text)' 
                                    : itemStatus.status === 'Under Processing'
                                    ? 'var(--status-info-text)'
                                    : itemStatus.status === 'Dispatched'
                                    ? 'var(--status-success-text)'
                                    : 'var(--cta-text)',
                                  border: `1px solid ${
                                    itemStatus.status === 'Ready for Dispatch' ? 'var(--status-success-border)' :
                                    itemStatus.status === 'Under Processing' ? 'var(--status-info-border)' :
                                    itemStatus.status === 'Dispatched' ? 'var(--status-success-border)' : 'var(--cta-border)'
                                  }`,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.2rem'
                                }}>
                                  {itemStatus.status === 'Ready for Dispatch' && '✓ Ready for Dispatch'}
                                  {itemStatus.status === 'Under Processing' && '⚙️ Under Processing'}
                                  {itemStatus.status === 'Pending' && '⏳ Pending'}
                                  {itemStatus.status === 'Dispatched' && '✓ Dispatched'}
                                </span>
                              </div>

                              {/* Progress indicator when partially or fully dispatched */}
                              {(dispatchedQty > 0 || isPartiallyDispatched) && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.7rem', paddingLeft: '0.2rem' }}>
                                  <span style={{ color: 'var(--status-success-text)', fontWeight: '800' }}>
                                    ✓ {dispatchedQty.toFixed(2)} MT disp.
                                  </span>
                                  {remainingQty > 0 ? (
                                    <span style={{ color: 'var(--cta-text)', fontWeight: '800' }}>
                                      • {remainingQty.toFixed(2)} MT left
                                    </span>
                                  ) : (
                                    <span style={{ color: 'var(--status-success-text)', fontWeight: '800' }}>
                                      • 100% fulfilled
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Item-level shortage note when pending */}
                              {itemStatus.status === 'Pending' && itemStatus.reason && (
                                <div style={{ fontSize: '0.67rem', color: 'var(--status-danger-text)', paddingLeft: '0.15rem', fontWeight: '600' }}>
                                  ⚠️ {itemStatus.reason}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </td>

                    {/* Total Value */}
                    <td>
                      <div style={{ fontWeight: '800', color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                        {formatCurrency(order.totalAmount)}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>+ 18% GST</div>
                    </td>

                    {/* Credit Period & Due Date */}
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Clock size={13} color={creditDays === 0 ? 'var(--status-success-text)' : 'var(--cta-text)'} />
                        <span style={{
                          fontWeight: '700',
                          fontSize: '0.78rem',
                          color: creditDays === 0 ? 'var(--status-success-text)' : 'var(--text-primary)',
                          backgroundColor: creditDays === 0 ? 'var(--status-success-bg)' : 'transparent',
                          padding: creditDays === 0 ? '0.1rem 0.4rem' : '0',
                          borderRadius: 'var(--radius-sm)'
                        }}>
                          {creditDays === 0 ? 'Advance / Immediate' : `${creditDays} Days Credit`}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--cta-text)', marginTop: '0.15rem' }}>
                        Due: {creditDays === 0 ? 'Immediate' : (order.dueDate ? formatDate(order.dueDate).slice(0, 11) : 'Standard Due')}
                      </div>
                    </td>

                    {/* Status Pill & Readiness */}
                    <td>
                      {isCancelled ? (
                        <span className="badge badge-danger" style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', fontWeight: '800' }}>
                          Cancelled
                        </span>
                      ) : effectiveStatus === 'Pending Approval' ? (
                        <div>
                          <span className="badge" style={{ 
                            fontSize: '0.74rem', 
                            padding: '0.28rem 0.65rem', 
                            fontWeight: '800',
                            backgroundColor: 'var(--cta-bg)',
                            color: 'var(--cta-text)',
                            border: '1.5px solid var(--cta-border)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}>
                            <Clock size={13} />
                            <span>Awaiting Admin Approval</span>
                          </span>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.25rem', fontWeight: '600' }}>
                            Submitted by {order.submittedBy?.name || 'Purchase'}
                          </div>
                        </div>
                      ) : isDispatched ? (
                        <span className="badge badge-success" style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', fontWeight: '800' }}>
                          Completed
                        </span>
                      ) : isPartiallyDispatched ? (
                        <div>
                          <span className="badge badge-warning" style={{ 
                            fontSize: '0.72rem', 
                            padding: '0.25rem 0.6rem', 
                            fontWeight: '800',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}>
                            <Truck size={12} />
                            <span>Partially Dispatched</span>
                          </span>
                          <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.25rem', fontWeight: '700' }}>
                            {order.dispatches?.length || 1} Consignment(s) Sent
                          </div>
                          {pendingCount > 0 && (
                            <div style={{
                              marginTop: '0.3rem',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              backgroundColor: 'var(--cta-bg)',
                              color: 'var(--cta-text)',
                              border: '1px solid var(--cta-border)',
                              borderRadius: 'var(--radius-sm)',
                              padding: '0.15rem 0.45rem',
                              fontSize: '0.67rem',
                              fontWeight: '800'
                            }}>
                              <Clock size={11} />
                              <span>Rest of Order: {pendingCount} Item{pendingCount > 1 ? 's' : ''} Pending</span>
                            </div>
                          )}
                        </div>
                      ) : isReady ? (
                        <span className="badge badge-info" style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', fontWeight: '800' }}>
                          Ready for Dispatch
                        </span>
                      ) : (
                        <span className="badge badge-warning" style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem', fontWeight: '800' }}>
                          {effectiveStatus}
                        </span>
                      )}

                      {/* Display how many items from the order are ready for dispatch and how many are pending in numbers */}
                      {!isDispatched && !isCancelled && effectiveStatus !== 'Pending Approval' && (
                        <div style={{ marginTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                          <div style={{ 
                            fontSize: '0.72rem', 
                            fontWeight: '800', 
                            color: readyCount === totalItems ? 'var(--status-success-text)' : isPartiallyDispatched && pendingCount > 0 ? 'var(--cta-text)' : 'var(--text-primary)' 
                          }}>
                            {isPartiallyDispatched ? (
                              <span>
                                {order.items.reduce((s, i) => s + (parseFloat(i.dispatchedQty) || 0), 0).toFixed(2)} MT disp. • {pendingCount} item{pendingCount > 1 ? 's' : ''} pending
                              </span>
                            ) : (
                              <span>
                                {readyCount} of {totalItems} item{totalItems > 1 ? 's' : ''} ready for dispatch
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                            {readyCount > 0 && (
                              <span style={{ color: 'var(--status-success-text)', fontWeight: '700' }}>
                                • {readyCount} ready
                              </span>
                            )}
                            {processingCount > 0 && (
                              <span style={{ color: 'var(--accent-text)', fontWeight: '700' }}>
                                • {processingCount} under processing
                              </span>
                            )}
                            {pendingCount > 0 && (
                              <span style={{ color: 'var(--cta-text)', fontWeight: '700' }}>
                                • {pendingCount} pending
                              </span>
                            )}
                          </div>
                        </div>
                      )}

                      {!isDispatched && !isCancelled && !isReady && !isFullyAvailable && effectiveStatus !== 'Pending Approval' && (
                        <div style={{ fontSize: '0.68rem', color: 'var(--status-danger-text)', marginTop: '0.25rem', fontWeight: '700' }}>
                          ⚠️ Shortage: {missingItems.map(m => `-${m.shortage}MT`).join(', ')} ({missingItems[0]?.reason || 'Needs Production'})
                        </div>
                      )}
                    </td>

                    {/* Actions & Order Management */}
                    <td style={{ textAlign: 'right' }}>
                      {effectiveStatus === 'Pending Approval' ? (
                        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                          {isAdmin ? (
                            <>
                              <button
                                onClick={() => handleApproveOrder(order)}
                                className="btn btn-success"
                                title="Approve order and move to active Order Pipeline for factory processing"
                                style={{
                                  padding: '0.35rem 0.75rem',
                                  fontSize: '0.75rem',
                                  fontWeight: '800',
                                  gap: '0.3rem',
                                  cursor: 'pointer'
                                }}
                              >
                                <CheckCircle2 size={14} />
                                <span>Approve Order</span>
                              </button>
                              <button
                                onClick={() => handleRejectOrder(order)}
                                className="btn btn-danger"
                                title="Reject this order"
                                style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', fontWeight: '800', gap: '0.25rem', cursor: 'pointer' }}
                              >
                                <XCircle size={14} />
                                <span>Reject</span>
                              </button>
                            </>
                          ) : (
                            <span style={{ fontSize: '0.73rem', color: 'var(--cta-text)', fontWeight: '700', paddingRight: '0.25rem' }}>
                              ⏳ Sent to Admin for Approval
                            </span>
                          )}
                          <button
                            onClick={() => setSelectedPrintOrder(order)}
                            className="btn btn-outline"
                            title="Preview Sales Order Details"
                            style={{ padding: '0.35rem 0.6rem', fontSize: '0.73rem', fontWeight: '700', gap: '0.25rem' }}
                          >
                            <Printer size={13} />
                            <span>Preview SO</span>
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeleteOrder(order)}
                              className="btn btn-danger"
                              title="Delete Order"
                              style={{ padding: '0.35rem 0.5rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.2rem' }}
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      ) : isCancelled ? (
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', justifyContent: 'flex-end' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                            Order Cancelled
                          </span>
                          <button
                            onClick={() => setSelectedPrintOrder(order)}
                            className="btn btn-outline"
                            title="Print Cancelled Sales Order Confirmation"
                            style={{ padding: '0.3rem 0.55rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.25rem' }}
                          >
                            <Printer size={13} />
                            <span>Print</span>
                          </button>
                          {isAdmin && (
                            <button
                              onClick={() => handleDeleteOrder(order)}
                              className="btn btn-danger"
                              title="Delete Order"
                              style={{ padding: '0.3rem 0.55rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.2rem' }}
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', alignItems: 'flex-end' }}>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center' }}>
                            
                            {/* ── STAGE 1: INITIAL STAGE (BEFORE READY FOR DO) ────────────────── */}
                            {!isDispatched && !isPartiallyDispatched && !isReady && (
                              <>
                                {/* 0. DISPATCH READY PART BUTTON (Admin & Sales) */}
                                {canCreateDO && readyCount > 0 && (
                                  <button
                                    onClick={() => handleOpenDispatchModal(order)}
                                    className="btn btn-success"
                                    title={`Dispatch ${readyCount} ready item(s) and create Delivery Order only for available portion`}
                                    style={{
                                      padding: '0.3rem 0.65rem',
                                      fontSize: '0.74rem',
                                      fontWeight: '800',
                                      gap: '0.25rem',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <Truck size={14} />
                                    <span>Dispatch Ready ({readyCount})</span>
                                  </button>
                                )}

                                {/* 1. PRODUCTION BUTTON (Admin & Purchase) */}
                                {canPlanFromOrder && (isAdmin || !isReady || pendingCount > 0) && (
                                  <button
                                    onClick={() => handleSendToProduction(order)}
                                    className="btn btn-outline"
                                    title={isAdmin ? 'Send pending order items directly to Production Planning' : 'Add production plan for this order (requires Admin approval)'}
                                    style={{
                                      padding: '0.3rem 0.55rem',
                                      fontSize: '0.73rem',
                                      fontWeight: '800',
                                      borderColor: 'var(--accent-border)',
                                      color: 'var(--accent-text)',
                                      backgroundColor: 'var(--bg-subtle)',
                                      gap: '0.25rem'
                                    }}
                                  >
                                    <Scissors size={13} />
                                    <span>{isAdmin ? 'Production' : 'Add Production'}{pendingCount > 0 ? ` (${pendingCount})` : ''}</span>
                                  </button>
                                )}

                                {/* 2. EDIT BUTTON (Admin Only) */}
                                {isAdmin && (
                                  <button
                                    onClick={() => setEditingOrder(order)}
                                    className="btn btn-secondary"
                                    title="Edit Order Details"
                                    style={{ padding: '0.3rem 0.55rem', fontSize: '0.73rem', fontWeight: '700', gap: '0.2rem' }}
                                  >
                                    <Edit3 size={13} />
                                    <span>Edit</span>
                                  </button>
                                )}

                                {/* 3. READY FOR DO BUTTON (Admin Only) */}
                                {canUpdateStatus && (
                                  <button
                                    onClick={() => handleMarkReadyForDO(order)}
                                    className="btn btn-secondary"
                                    title="Mark order produced & ready for Delivery Order (DO)"
                                    style={{ 
                                      padding: '0.3rem 0.55rem', 
                                      fontSize: '0.73rem',
                                      fontWeight: '800',
                                      color: 'var(--accent-text)',
                                      borderColor: 'var(--accent-border)',
                                      backgroundColor: 'var(--bg-subtle)',
                                      gap: '0.25rem'
                                    }}
                                  >
                                    <CheckCircle2 size={13} />
                                    <span>Ready FOR DO</span>
                                  </button>
                                )}

                                {/* 4. QR TAG & PRINT SO (View access for all roles) */}
                                <button
                                  onClick={() => setSelectedQrOrder(order)}
                                  className="btn btn-secondary"
                                  title="View Order QR Gate Pass Tag"
                                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.73rem', fontWeight: '700', gap: '0.25rem' }}
                                >
                                  <QrCode size={13} />
                                  <span>QR Tag</span>
                                </button>

                                <button
                                  onClick={() => setSelectedPrintOrder(order)}
                                  className="btn btn-outline"
                                  title="Preview & Print Official Sales Order"
                                  style={{
                                    padding: '0.3rem 0.55rem',
                                    fontSize: '0.73rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--accent-border)',
                                    color: 'var(--accent-text)',
                                    backgroundColor: 'var(--bg-subtle)',
                                    gap: '0.25rem'
                                  }}
                                >
                                  <Printer size={13} />
                                  <span>Print SO</span>
                                </button>

                                {/* 5. DELETE BUTTON (Admin Only) */}
                                {isAdmin && (
                                  <button
                                    onClick={() => handleDeleteOrder(order)}
                                    className="btn btn-danger"
                                    title="Delete Order"
                                    style={{ padding: '0.3rem 0.5rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.2rem' }}
                                  >
                                    <Trash2 size={13} />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </>
                            )}

                            {/* ── STAGE 2: POST READY FOR DO STAGE (CREATE DO, DISPATCH, QR TAG & DELETE) ── */}
                            {!isDispatched && !isPartiallyDispatched && isReady && (
                              <>
                                {/* 1. CREATE DO BUTTON (Admin & Sales) */}
                                {canCreateDO && !order.vehicleDetails?.vehicleNo && (
                                  <button
                                    onClick={() => handleOpenDispatchModal(order)}
                                    className="btn btn-secondary"
                                    title="Click to generate Delivery Order (DO)"
                                    style={{ 
                                      padding: '0.3rem 0.55rem', 
                                      fontSize: '0.73rem',
                                      fontWeight: '800',
                                      color: 'var(--cta-text)',
                                      borderColor: 'var(--cta-border)',
                                      backgroundColor: 'var(--cta-bg)',
                                      gap: '0.25rem',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <FileText size={13} />
                                    <span>Create DO</span>
                                  </button>
                                )}

                                {/* 2. DISPATCH BUTTON (Admin & Sales) */}
                                {canCreateDO && (
                                  <button
                                    onClick={() => handleOpenDispatchModal(order)}
                                    className="btn btn-success"
                                    title="Dispatch order / consignment & log gate pass"
                                    style={{ 
                                      padding: '0.3rem 0.65rem', 
                                      fontSize: '0.74rem',
                                      fontWeight: '800',
                                      gap: '0.25rem',
                                      cursor: 'pointer'
                                    }}
                                  >
                                    <Truck size={14} />
                                    <span>Dispatch</span>
                                  </button>
                                )}

                                {/* 3. QR TAG BUTTON */}
                                <button
                                  onClick={() => setSelectedQrOrder(order)}
                                  className="btn btn-primary"
                                  title="Generate & View Aligned Order QR Gate Pass Tag"
                                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.25rem', cursor: 'pointer' }}
                                >
                                  <QrCode size={13} />
                                  <span>QR Tag</span>
                                </button>

                                {/* 4. PRINT SALES ORDER BUTTON */}
                                <button
                                  onClick={() => setSelectedPrintOrder(order)}
                                  className="btn btn-outline"
                                  title="Preview & Print Official Sales Order"
                                  style={{
                                    padding: '0.3rem 0.55rem',
                                    fontSize: '0.73rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--accent-border)',
                                    color: 'var(--accent-text)',
                                    backgroundColor: 'var(--bg-subtle)',
                                    gap: '0.25rem'
                                  }}
                                >
                                  <Printer size={13} />
                                  <span>Print SO</span>
                                </button>

                                {/* 5. DELETE BUTTON (Admin Only) */}
                                {isAdmin && (
                                  <button
                                    onClick={() => handleDeleteOrder(order)}
                                    className="btn btn-danger"
                                    title="Delete Order"
                                    style={{ padding: '0.3rem 0.5rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.2rem' }}
                                  >
                                    <Trash2 size={13} />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </>
                            )}

                            {/* ── STAGE 3: PARTIALLY DISPATCHED STAGE ── */}
                            {isPartiallyDispatched && (
                              <>
                                {/* 1. DISPATCH MORE BUTTON (Admin & Sales) */}
                                {canCreateDO && (
                                  <button
                                    onClick={() => handleOpenDispatchModal(order)}
                                    className="btn btn-success"
                                    title="Dispatch next consignment / remaining quantities"
                                    style={{ 
                                      padding: '0.3rem 0.65rem', 
                                      fontSize: '0.74rem', 
                                      fontWeight: '800', 
                                      gap: '0.25rem', 
                                      cursor: 'pointer' 
                                    }}
                                  >
                                    <Truck size={14} />
                                    <span>Dispatch More</span>
                                  </button>
                                )}

                                {/* 2. PRODUCTION BUTTON FOR REMAINING PENDING ITEMS (Admin & Purchase) */}
                                {canPlanFromOrder && pendingCount > 0 && (
                                  <button
                                    onClick={() => handleSendToProduction(order)}
                                    className="btn btn-outline"
                                    title={isAdmin ? 'Send remaining pending items directly to Production Planning' : 'Add production plan for remaining items (requires Admin approval)'}
                                    style={{
                                      padding: '0.3rem 0.55rem',
                                      fontSize: '0.73rem',
                                      fontWeight: '800',
                                      borderColor: 'var(--accent-border)',
                                      color: 'var(--accent-text)',
                                      backgroundColor: 'var(--bg-subtle)',
                                      gap: '0.25rem'
                                    }}
                                  >
                                    <Scissors size={13} />
                                    <span>{isAdmin ? 'Production' : 'Add Production'} ({pendingCount})</span>
                                  </button>
                                )}

                                {/* 3. DO HISTORY / PDF BUTTON */}
                                {canCreateDO ? (
                                  <button
                                    onClick={() => handleOpenDispatchModal(order)}
                                    className="btn btn-outline"
                                    title="View past consignments and download DO PDFs"
                                    style={{ 
                                      padding: '0.3rem 0.55rem', 
                                      fontSize: '0.73rem', 
                                      fontWeight: '800', 
                                      borderColor: 'var(--status-success-border)', 
                                      color: 'var(--status-success-text)', 
                                      gap: '0.25rem', 
                                      cursor: 'pointer' 
                                    }}
                                  >
                                    <FileText size={13} />
                                    <span>DOs ({order.dispatches?.length || 1})</span>
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => {
                                      const lastDisp = order.dispatches?.[order.dispatches.length - 1] || null;
                                      generateDeliveryOrderPDF(order, order.vehicleDetails || {}, lastDisp);
                                    }}
                                    className="btn btn-outline"
                                    title="Download latest Delivery Order PDF"
                                    style={{ 
                                      padding: '0.3rem 0.55rem', 
                                      fontSize: '0.73rem', 
                                      fontWeight: '800', 
                                      borderColor: 'var(--status-success-border)', 
                                      color: 'var(--status-success-text)', 
                                      gap: '0.25rem'
                                    }}
                                  >
                                    <Download size={13} />
                                    <span>DO PDF ({order.dispatches?.length || 1})</span>
                                  </button>
                                )}

                                {/* 4. QR PASS BUTTON */}
                                <button
                                  onClick={() => setSelectedQrOrder(order)}
                                  className="btn btn-primary"
                                  title="Generate & View Aligned Order QR Gate Pass Tag"
                                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.25rem', cursor: 'pointer' }}
                                >
                                  <QrCode size={13} />
                                  <span>QR Pass</span>
                                </button>

                                {/* 5. PRINT SALES ORDER BUTTON */}
                                <button
                                  onClick={() => setSelectedPrintOrder(order)}
                                  className="btn btn-outline"
                                  title="Preview & Print Official Sales Order"
                                  style={{
                                    padding: '0.3rem 0.55rem',
                                    fontSize: '0.73rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--accent-border)',
                                    color: 'var(--accent-text)',
                                    backgroundColor: 'var(--bg-subtle)',
                                    gap: '0.25rem'
                                  }}
                                >
                                  <Printer size={13} />
                                  <span>Print SO</span>
                                </button>

                                {/* 6. DELETE BUTTON (Admin Only) */}
                                {isAdmin && (
                                  <button
                                    onClick={() => handleDeleteOrder(order)}
                                    className="btn btn-danger"
                                    title="Delete Order"
                                    style={{ padding: '0.3rem 0.5rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.2rem' }}
                                  >
                                    <Trash2 size={13} />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </>
                            )}

                            {/* ── STAGE 4: FULLY DISPATCHED / COMPLETED STAGE ── */}
                            {isDispatched && (
                              <>
                                <button
                                  onClick={() => {
                                    if (canCreateDO && order.dispatches && order.dispatches.length > 1) {
                                      handleOpenDispatchModal(order);
                                    } else {
                                      const lastDisp = order.dispatches?.[order.dispatches.length - 1] || order.dispatches?.[0] || null;
                                      generateDeliveryOrderPDF(order, order.vehicleDetails || {}, lastDisp);
                                    }
                                  }}
                                  className="btn btn-outline"
                                  title="Download Delivery Order (DO) PDF"
                                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.25rem', borderColor: 'var(--status-success-border)', color: 'var(--status-success-text)' }}
                                >
                                  <Download size={13} />
                                  <span>{order.dispatches?.length > 1 ? `DOs (${order.dispatches.length})` : 'DO PDF'}</span>
                                </button>

                                <button
                                  onClick={() => setSelectedQrOrder(order)}
                                  className="btn btn-primary"
                                  title="Generate & View Aligned Order QR Gate Pass"
                                  style={{ padding: '0.3rem 0.55rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.25rem' }}
                                >
                                  <QrCode size={13} />
                                  <span>QR Pass</span>
                                </button>

                                <button
                                  onClick={() => setSelectedPrintOrder(order)}
                                  className="btn btn-outline"
                                  title="Preview & Print Official Sales Order"
                                  style={{
                                    padding: '0.3rem 0.55rem',
                                    fontSize: '0.73rem',
                                    fontWeight: '800',
                                    borderColor: 'var(--accent-border)',
                                    color: 'var(--accent-text)',
                                    backgroundColor: 'var(--bg-subtle)',
                                    gap: '0.25rem'
                                  }}
                                >
                                  <Printer size={13} />
                                  <span>Print SO</span>
                                </button>

                                {isAdmin && (
                                  <button
                                    onClick={() => handleDeleteOrder(order)}
                                    className="btn btn-danger"
                                    title="Delete Order"
                                    style={{ padding: '0.3rem 0.5rem', fontSize: '0.73rem', fontWeight: '800', gap: '0.2rem' }}
                                  >
                                    <Trash2 size={13} />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </>
                            )}

                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Modals */}
      <CreateOrderModal
        isOpen={isCreateModalOpen || !!editingOrder}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingOrder(null);
        }}
        onCreateOrder={createOrder}
        onUpdateOrder={updateOrder}
        orderToEdit={editingOrder}
      />

      <OrderQRCodeModal
        isOpen={!!selectedQrOrder}
        onClose={() => setSelectedQrOrder(null)}
        order={selectedQrOrder}
      />

      <DeliveryOrderModal
        isOpen={!!selectedDoOrder && canCreateDO}
        onClose={() => setSelectedDoOrder(null)}
        order={selectedDoOrder}
        onConfirmDispatch={handleConfirmDispatchAndComplete}
      />

      <SalesOrderPrintModal
        isOpen={!!selectedPrintOrder}
        onClose={() => setSelectedPrintOrder(null)}
        order={selectedPrintOrder}
      />

      <AssignCustomerNumberModal
        isOpen={!!selectedAssignCustOrder}
        onClose={() => setSelectedAssignCustOrder(null)}
        order={selectedAssignCustOrder}
      />
    </div>
  );
};
