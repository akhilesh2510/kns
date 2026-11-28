import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../UI/Modal';
import { useInventory } from '../../context/InventoryContext';
import { useOrders } from '../../context/OrderContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { generateDeliveryOrderPDF } from '../../utils/pdfGenerator';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { 
  Truck, 
  Download, 
  CheckCircle2, 
  AlertTriangle, 
  Layers, 
  Info, 
  Clock, 
  ChevronDown, 
  ChevronUp 
} from 'lucide-react';

export const DeliveryOrderModal = ({ isOpen, onClose, order, onConfirmDispatch }) => {
  const { products } = useInventory();
  const { checkOrderItemStatus } = useOrders();
  const { isAdmin, canCreateDeliveryOrder } = useAuth();
  const { showToast } = useDb();

  const existingVehicle = order?.vehicleDetails || {};

  const [vehicleNo, setVehicleNo] = useState(existingVehicle.vehicleNo || '');
  const [driverName, setDriverName] = useState(existingVehicle.driverName || '');
  const [driverPhone, setDriverPhone] = useState(existingVehicle.driverPhone || '');
  const [transporterName, setTransporterName] = useState(existingVehicle.transporterName || '');
  const [ewayBillNo, setEwayBillNo] = useState(existingVehicle.ewayBillNo || '');
  const [remarks, setRemarks] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  // Dispatch items selection state: map itemIndex => { selected: boolean, dispatchQty: number }
  const [itemSelections, setItemSelections] = useState({});

  // Reset or initialize state when order changes or modal opens
  useEffect(() => {
    if (order) {
      const v = order.vehicleDetails || {};
      setVehicleNo(v.vehicleNo || '');
      setDriverName(v.driverName || '');
      setDriverPhone(v.driverPhone || '');
      setTransporterName(v.transporterName || '');
      setEwayBillNo(v.ewayBillNo || '');
      setRemarks('');

      // Initialize item selection map with item-level status check & excess stock handling
      const initialMap = {};
      (order.items || []).forEach((item, idx) => {
        const ordered = parseFloat(item.quantity) || 0;
        const dispatched = parseFloat(item.dispatchedQty) || 0;
        const excessProduced = parseFloat(item.excessProducedMT) || 0;
        const deliverable = item.deliverableQuantity ? parseFloat(item.deliverableQuantity) : (ordered + excessProduced);
        const remaining = Math.max(0, parseFloat((deliverable - dispatched).toFixed(3)));

        const itemStatusObj = checkOrderItemStatus ? checkOrderItemStatus(item, order) : null;
        let availStock = 0;
        if (itemStatusObj && itemStatusObj.availableMT !== undefined) {
          availStock = itemStatusObj.availableMT;
        } else {
          const prod = products.find(p => p.id === item.productId || p.sku === item.sku);
          availStock = prod ? prod.quantity : 0;
        }

        const isReadyForDO = itemStatusObj ? itemStatusObj.isReady : true;

        // Auto-select ONLY remaining items that have stock/are ready for dispatch (including all excess stock produced!)
        initialMap[idx] = {
          selected: remaining > 0 && isReadyForDO,
          dispatchQty: remaining > 0 && isReadyForDO ? remaining : 0,
          remaining,
          ordered,
          excessProduced,
          deliverable,
          availStock,
          itemStatus: itemStatusObj,
          isReady: isReadyForDO
        };
      });
      setItemSelections(initialMap);
    }
  }, [order, products, isOpen]);

  // Calculations
  const orderItems = order?.items || [];

  const totalOrderedMT = useMemo(() => {
    return orderItems.reduce((sum, i) => sum + (parseFloat(i.quantity) || 0), 0);
  }, [orderItems]);

  const totalPreviouslyDispatchedMT = useMemo(() => {
    return orderItems.reduce((sum, i) => sum + (parseFloat(i.dispatchedQty) || 0), 0);
  }, [orderItems]);

  const totalRemainingMT = Math.max(0, parseFloat((totalOrderedMT - totalPreviouslyDispatchedMT).toFixed(3)));

  // Ready and pending items count
  const readyItemsCount = useMemo(() => {
    return Object.values(itemSelections).filter(s => s.remaining > 0 && s.isReady).length;
  }, [itemSelections]);

  const pendingItemsCount = useMemo(() => {
    return Object.values(itemSelections).filter(s => s.remaining > 0 && !s.isReady).length;
  }, [itemSelections]);

  const pendingMT = useMemo(() => {
    return Object.values(itemSelections)
      .filter(s => s.remaining > 0 && !s.isReady)
      .reduce((sum, s) => sum + (s.remaining || 0), 0);
  }, [itemSelections]);

  const hasPendingItems = pendingItemsCount > 0;

  // Current Consignment Selected Items
  const currentConsignmentItems = useMemo(() => {
    return orderItems
      .map((item, idx) => {
        const state = itemSelections[idx] || {};
        if (!state.selected) return null;
        const qty = parseFloat(state.dispatchQty) || 0;
        if (qty <= 0) return null;
        const rate = item.unitPrice || ((parseFloat(item.basicRate) || 0) + (parseFloat(item.loadingExpense) || 0) + (parseFloat(item.freight) || 0));
        return {
          ...item,
          itemIndex: idx,
          dispatchQty: qty,
          unitPrice: rate,
          lineTotal: qty * rate
        };
      })
      .filter(Boolean);
  }, [orderItems, itemSelections]);

  const consignmentMT = useMemo(() => {
    return currentConsignmentItems.reduce((sum, i) => sum + i.dispatchQty, 0);
  }, [currentConsignmentItems]);

  const consignmentValue = useMemo(() => {
    return currentConsignmentItems.reduce((sum, i) => sum + i.lineTotal, 0);
  }, [currentConsignmentItems]);

  const remainingAfterThisConsignment = Math.max(0, parseFloat((totalRemainingMT - consignmentMT).toFixed(3)));
  const isOrderFullyFulfilledAfterThis = remainingAfterThisConsignment === 0 && consignmentMT > 0;

  // Validation
  const hasSelectedItems = currentConsignmentItems.length > 0;
  const isVehicleValid = vehicleNo.trim().length > 0;

  // Check for any stock shortages or quantity overflow
  const validationErrors = useMemo(() => {
    const errors = [];
    currentConsignmentItems.forEach(i => {
      const state = itemSelections[i.itemIndex] || {};
      const maxRemaining = state.remaining || 0;
      if (i.dispatchQty > maxRemaining) {
        errors.push(`${i.name}: Entered ${i.dispatchQty} MT exceeds remaining balance (${maxRemaining} MT)`);
      }
      const prod = products.find(p => p.id === i.productId || p.sku === i.sku);
      const stock = state.availStock !== undefined ? state.availStock : (prod ? prod.quantity : 0);
      if (!state.isReady && stock < i.dispatchQty) {
        errors.push(`${i.name}: Requested ${i.dispatchQty} MT exceeds warehouse stock (${stock} MT available)`);
      }
    });
    return errors;
  }, [currentConsignmentItems, itemSelections, products]);

  const canConfirmDispatch = hasSelectedItems && isVehicleValid && validationErrors.length === 0;

  const handleToggleItem = (idx) => {
    setItemSelections(prev => {
      const curr = prev[idx] || {};
      const newSelected = !curr.selected;
      return {
        ...prev,
        [idx]: {
          ...curr,
          selected: newSelected,
          dispatchQty: newSelected ? (curr.dispatchQty || curr.remaining || 0) : 0
        }
      };
    });
  };

  const handleQtyChange = (idx, value) => {
    const val = parseFloat(value);
    setItemSelections(prev => {
      const curr = prev[idx] || {};
      return {
        ...prev,
        [idx]: {
          ...curr,
          dispatchQty: isNaN(val) ? '' : val,
          selected: !isNaN(val) && val > 0 ? true : curr.selected
        }
      };
    });
  };

  const handleSetMaxQty = (idx) => {
    setItemSelections(prev => {
      const curr = prev[idx] || {};
      return {
        ...prev,
        [idx]: {
          ...curr,
          selected: true,
          dispatchQty: curr.remaining
        }
      };
    });
  };

  const handleSelectAllReady = () => {
    setItemSelections(prev => {
      const next = { ...prev };
      orderItems.forEach((item, idx) => {
        const remaining = prev[idx]?.remaining || 0;
        const isReady = prev[idx]?.isReady;
        if (remaining > 0 && isReady) {
          next[idx] = {
            ...next[idx],
            selected: true,
            dispatchQty: remaining
          };
        }
      });
      return next;
    });
  };

  const getVehicleDetailsObj = () => ({
    vehicleNo: vehicleNo.trim().toUpperCase() || '',
    driverName: driverName.trim() || '',
    driverPhone: driverPhone.trim() || '',
    transporterName: transporterName.trim() || '',
    ewayBillNo: ewayBillNo.trim() || '',
    remarks: remarks.trim()
  });

  const handlePreviewConsignmentDO = () => {
    if (!hasSelectedItems) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please select at least one item to dispatch.'
      });
      return;
    }
    const vDetails = getVehicleDetailsObj();
    const nextConsignmentIndex = (order.dispatches?.length || 0) + 1;
    const previewConsignment = {
      dispatchId: `DO-${order.id.replace(/^KNS\/SO\//, '').replace(/^ORD-/, '').replace(/[^a-zA-Z0-9]/g, '-')}-C${nextConsignmentIndex} (PREVIEW)`,
      consignmentIndex: nextConsignmentIndex,
      dispatchedAt: new Date().toISOString(),
      vehicleDetails: vDetails,
      items: currentConsignmentItems,
      consignmentTotalMT: consignmentMT,
      consignmentTotalValue: consignmentValue
    };
    generateDeliveryOrderPDF(order, vDetails, previewConsignment);
  };

  const handleConfirmAndComplete = () => {
    if (!isAdmin && !canCreateDeliveryOrder) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'Only Administrators can create Delivery Orders (DO) or dispatch consignments.'
      });
      return;
    }
    if (!vehicleNo.trim()) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please enter Vehicle / Truck Number.'
      });
      return;
    }
    if (!hasSelectedItems) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please select at least one item and enter quantity to dispatch.'
      });
      return;
    }
    if (validationErrors.length > 0) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: validationErrors.join(' | ')
      });
      return;
    }

    const vDetails = getVehicleDetailsObj();
    const nextConsignmentIndex = (order.dispatches?.length || 0) + 1;
    const dispatchId = `DO-${order.id.replace(/^KNS\/SO\//, '').replace(/^ORD-/, '').replace(/[^a-zA-Z0-9]/g, '-')}-C${nextConsignmentIndex}`;

    const consignmentPayload = {
      dispatchId,
      consignmentIndex: nextConsignmentIndex,
      dispatchedAt: new Date().toISOString(),
      vehicleDetails: vDetails,
      items: currentConsignmentItems,
      consignmentTotalMT: consignmentMT,
      consignmentTotalValue: consignmentValue
    };

    // 1. Generate & download Delivery Order (DO) PDF for this consignment
    generateDeliveryOrderPDF(order, vDetails, consignmentPayload);

    // 2. Mark order as partially or fully dispatched and deduct stock
    if (onConfirmDispatch) {
      onConfirmDispatch(order.id, vDetails, currentConsignmentItems);
    }
    onClose();
  };

  if (!isOpen || !order || (!isAdmin && !canCreateDeliveryOrder)) return null;

  const isAlreadyFullyDispatched = order.status === 'Completed' || (order.items && order.items.every(i => (i.dispatchedQty || 0) >= i.quantity));
  const pastDispatches = order.dispatches || [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Delivery Order (DO) & Dispatch Hub — ${order.id}`}
      maxWidth="780px"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem' }}>
            <span style={{ color: 'var(--text-muted)' }}>Consignment:</span>
            <strong style={{ color: consignmentMT > 0 ? 'var(--accent-primary)' : 'var(--text-muted)' }}>
              {consignmentMT.toFixed(2)} MT ({formatCurrency(consignmentValue)})
            </strong>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <button onClick={onClose} className="btn btn-secondary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem' }}>
              Close
            </button>

            {isAlreadyFullyDispatched ? (
              <button 
                onClick={() => {
                  const lastDisp = pastDispatches[pastDispatches.length - 1];
                  generateDeliveryOrderPDF(order, order.vehicleDetails, lastDisp || null);
                }} 
                className="btn btn-primary"
                style={{ padding: '0.45rem 1rem', fontSize: '0.84rem' }}
              >
                <Download size={16} />
                <span>Download Latest DO PDF</span>
              </button>
            ) : (
              <>
                <button 
                  onClick={handlePreviewConsignmentDO} 
                  className="btn btn-outline"
                  disabled={!hasSelectedItems}
                  style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem', gap: '0.35rem' }}
                >
                  <Download size={15} />
                  <span>Preview DO PDF</span>
                </button>

                <button 
                  onClick={handleConfirmAndComplete} 
                  className={`btn ${canConfirmDispatch ? 'btn-success' : 'btn-secondary'}`} 
                  disabled={!canConfirmDispatch}
                  style={{ 
                    padding: '0.45rem 1.1rem',
                    fontSize: '0.85rem',
                    fontWeight: '800',
                    gap: '0.4rem',
                    cursor: canConfirmDispatch ? 'pointer' : 'not-allowed',
                    opacity: canConfirmDispatch ? 1 : 0.6
                  }}
                >
                  <Truck size={16} />
                  <span>
                    {isOrderFullyFulfilledAfterThis 
                      ? 'Dispatch & Complete Order' 
                      : `Dispatch Consignment (${consignmentMT.toFixed(2)} MT)`}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>

        {/* 1. Header Banner & Order Progress Summary */}
        <div 
          className="glass-card" 
          style={{
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            backgroundColor: isAlreadyFullyDispatched ? 'var(--status-success-bg)' : 'var(--bg-subtle)',
            borderColor: isAlreadyFullyDispatched ? 'var(--status-success-border)' : 'var(--bg-subtle-border)',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--bg-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: `1px solid ${isAlreadyFullyDispatched ? 'var(--status-success-border)' : 'var(--bg-subtle-border)'}`
            }}>
              <Truck size={22} color={isAlreadyFullyDispatched ? 'var(--status-success-text)' : 'var(--accent-text)'} />
            </div>
            <div>
              <div style={{ fontSize: '0.98rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                {isAlreadyFullyDispatched ? 'Order Fully Dispatched & Completed' : 'Factory Dispatch & Partial Lorry Clearance'}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                <span>Customer: <strong>{order.customerName}</strong></span>
                {order.customerNumber && (
                  <span className="badge badge-info" style={{ fontFamily: 'monospace', fontSize: '0.68rem', padding: '0.05rem 0.35rem' }}>
                    {order.customerNumber}
                  </span>
                )}
                {order.gstNumber && (
                  <span style={{ fontFamily: 'monospace', color: 'var(--accent-primary)', fontSize: '0.72rem' }}>
                    • GSTIN: {order.gstNumber}
                  </span>
                )}
                <span>• {order.items.length} Order Item(s)</span>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Fulfillment Progress
              </div>
              <div style={{ fontSize: '0.92rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                {totalPreviouslyDispatchedMT.toFixed(2)} / {totalOrderedMT.toFixed(2)} MT
                <span style={{ fontSize: '0.75rem', color: 'var(--accent-secondary)', marginLeft: '0.35rem' }}>
                  ({Math.round((totalPreviouslyDispatchedMT / (totalOrderedMT || 1)) * 100)}%)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 2. Order Line Item Selector (Partial Dispatch Table) */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label style={{ fontSize: '0.85rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Layers size={16} color="var(--accent-primary)" />
              <span>Select Items &amp; Quantity to Dispatch on this Truck:</span>
            </label>
            {!isAlreadyFullyDispatched && (
              <button 
                type="button" 
                onClick={handleSelectAllReady}
                className="btn btn-outline"
                style={{ padding: '0.2rem 0.6rem', fontSize: '0.72rem', fontWeight: '700' }}
              >
                {hasPendingItems ? `Select Ready Items (${readyItemsCount})` : 'Select All Remaining'}
              </button>
            )}
          </div>

          {/* Excess Stock Auto-Dispatch Banner (Requirement 1) */}
          {(order.items || []).some(it => (parseFloat(it.excessProducedMT) || 0) > 0) && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--status-success-bg)',
              border: '1.5px solid var(--status-success-border)',
              fontSize: '0.8rem',
              color: 'var(--status-success-text)'
            }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: '800', marginBottom: '0.15rem' }}>
                  ⚡ Excess Stock Directive: All Excess Production Dispatched to Customer
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  A total of <strong>+{(order.items || []).reduce((s, it) => s + (parseFloat(it.excessProducedMT) || 0), 0).toFixed(3)} MT</strong> excess stock produced against this order is automatically allocated for dispatch to <strong>{order.customerName}</strong>. Warehouse inventory will be depleted accordingly.
                </div>
              </div>
            </div>
          )}

          {/* Partial Consignment Mode Alert Banner */}
          {hasPendingItems && !isAlreadyFullyDispatched && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.75rem 1rem',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--cta-bg)',
              border: '1px solid var(--cta-border)',
              fontSize: '0.8rem',
              color: 'var(--cta-text)'
            }}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: '800', marginBottom: '0.15rem' }}>
                  Partial Consignment Dispatch Mode
                </div>
                <div style={{ color: 'var(--text-secondary)' }}>
                  Creating Delivery Order only for the <strong>{readyItemsCount} ready item(s) ({consignmentMT.toFixed(2)} MT)</strong>. The remaining <strong>{pendingItemsCount} item(s) ({pendingMT.toFixed(2)} MT)</strong> will remain <strong>Pending</strong> in the Order Pipeline.
                </div>
              </div>
            </div>
          )}

          <div style={{
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md)',
            overflow: 'hidden',
            backgroundColor: 'var(--bg-card)'
          }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-input)', borderBottom: '1px solid var(--border-color)', textAlign: 'left', color: 'var(--text-muted)' }}>
                  <th style={{ padding: '0.6rem 0.75rem', width: '36px' }}>#</th>
                  <th style={{ padding: '0.6rem 0.75rem' }}>Item Description &amp; Specs</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>Ordered</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>Dispatched</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>Remaining</th>
                  <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>Stock In Yard</th>
                  <th style={{ padding: '0.6rem 0.75rem', width: '170px', textAlign: 'right' }}>Dispatch Qty (MT)</th>
                </tr>
              </thead>
              <tbody>
                {orderItems.map((item, idx) => {
                  const state = itemSelections[idx] || {};
                  const ordered = parseFloat(item.quantity) || 0;
                  const dispatched = parseFloat(item.dispatchedQty) || 0;
                  const remaining = Math.max(0, parseFloat((ordered - dispatched).toFixed(3)));
                  const isItemFulfilled = remaining === 0;
                  const isItemReady = state.isReady;
                  const isItemPending = !isItemReady && !isItemFulfilled;

                  const type = item.orderType || 'Coils';
                  const spec = type === 'Sheets'
                    ? `${item.thickness || '1.2mm'}x${item.width || '1250mm'}x${item.length || '2500mm'}`
                    : type === 'Slit Coils'
                    ? `${item.thickness || '2.5mm'}x${item.width || '150mm'}`
                    : item.coilNo || item.sku;

                  const prod = products.find(p => p.id === item.productId || p.sku === item.sku);
                  const stock = state.availStock !== undefined ? state.availStock : (prod ? prod.quantity : 0);
                  const hasStockShortage = stock < (parseFloat(state.dispatchQty) || 0);

                  return (
                    <tr 
                      key={idx} 
                      style={{ 
                        borderBottom: '1px solid var(--border-color)',
                        backgroundColor: state.selected ? 'var(--bg-subtle)' : isItemFulfilled ? 'var(--status-success-bg)' : isItemPending ? 'var(--cta-bg)' : 'transparent',
                        opacity: isItemFulfilled ? 0.75 : 1
                      }}
                    >
                      {/* Checkbox */}
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                        <input 
                          type="checkbox"
                          checked={!!state.selected}
                          disabled={isItemFulfilled || isAlreadyFullyDispatched || isItemPending}
                          onChange={() => handleToggleItem(idx)}
                          title={isItemPending ? "Item is pending production / shortage — cannot be dispatched" : ""}
                          style={{ 
                            cursor: isItemFulfilled || isItemPending ? 'not-allowed' : 'pointer', 
                            width: '16px', 
                            height: '16px', 
                            accentColor: 'var(--accent-primary)',
                            opacity: isItemPending ? 0.35 : 1
                          }}
                        />
                      </td>

                      {/* Description & Type & Item Status */}
                      <td style={{ padding: '0.6rem 0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span style={{ 
                              fontSize: '0.65rem', 
                              padding: '0.1rem 0.4rem', 
                              borderRadius: 'var(--radius-sm)',
                              fontWeight: '800',
                              backgroundColor: type === 'Sheets' ? 'var(--status-info-bg)' : type === 'Slit Coils' ? 'var(--cta-bg)' : 'var(--bg-subtle)',
                              color: type === 'Sheets' ? 'var(--status-info-text)' : type === 'Slit Coils' ? 'var(--cta-text)' : 'var(--accent-text)'
                            }}>
                              {type}
                            </span>
                            <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{item.name}</span>
                          </div>

                          {/* Item-level status badge */}
                          {state.itemStatus && (
                            <span style={{
                              fontSize: '0.63rem',
                              fontWeight: '800',
                              padding: '0.1rem 0.4rem',
                              borderRadius: 'var(--radius-sm)',
                              backgroundColor: state.itemStatus.status === 'Ready for Dispatch' 
                                ? 'var(--status-success-bg)' 
                                : state.itemStatus.status === 'Under Processing'
                                ? 'var(--status-info-bg)'
                                : 'var(--cta-bg)',
                              color: state.itemStatus.status === 'Ready for Dispatch' 
                                ? 'var(--status-success-text)' 
                                : state.itemStatus.status === 'Under Processing'
                                ? 'var(--status-info-text)'
                                : 'var(--cta-text)',
                              border: `1px solid ${
                                state.itemStatus.status === 'Ready for Dispatch' ? 'var(--status-success-border)' :
                                state.itemStatus.status === 'Under Processing' ? 'var(--status-info-border)' : 'var(--cta-border)'
                              }`
                            }}>
                              {state.itemStatus.status === 'Ready for Dispatch' && '✓ Ready'}
                              {state.itemStatus.status === 'Under Processing' && '⚙️ Processing'}
                              {state.itemStatus.status === 'Pending' && '⏳ Pending'}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.1rem', fontFamily: 'monospace' }}>
                          Specs: {spec}
                        </div>
                      </td>

                      {/* Ordered */}
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center', fontWeight: '600', color: 'var(--text-primary)' }}>
                        <div>{ordered.toFixed(2)} MT</div>
                        {parseFloat(item.excessProducedMT) > 0 && (
                          <div style={{ fontSize: '0.66rem', color: 'var(--status-success-text)', fontWeight: '800' }}>
                            +{parseFloat(item.excessProducedMT).toFixed(2)} Excess
                          </div>
                        )}
                      </td>

                      {/* Dispatched */}
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center', color: dispatched > 0 ? 'var(--status-success-text)' : 'var(--text-muted)', fontWeight: '700' }}>
                        {dispatched.toFixed(2)} MT
                      </td>

                      {/* Remaining */}
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                        {isItemFulfilled ? (
                          <span style={{ color: 'var(--status-success-text)', fontSize: '0.72rem', fontWeight: '800', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                            <CheckCircle2 size={12} /> Fulfilled
                          </span>
                        ) : (
                          <strong style={{ color: isItemPending ? 'var(--cta-text)' : 'var(--text-primary)' }}>
                            {remaining.toFixed(2)} MT
                            {parseFloat(item.excessProducedMT) > 0 && (
                              <span style={{ fontSize: '0.68rem', color: 'var(--status-success-text)', display: 'block', fontWeight: '700' }}>
                                (incl. excess)
                              </span>
                            )}
                          </strong>
                        )}
                      </td>

                      {/* Warehouse Stock */}
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>
                        <span style={{
                          fontSize: '0.72rem',
                          fontWeight: '700',
                          padding: '0.15rem 0.4rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: isItemReady ? 'var(--status-success-bg)' : 'var(--status-danger-bg)',
                          color: isItemReady ? 'var(--status-success-text)' : 'var(--status-danger-text)',
                          border: `1px solid ${isItemReady ? 'var(--status-success-border)' : 'var(--status-danger-border)'}`
                        }}>
                          {isItemReady ? `✓ ${stock.toFixed(2)} MT` : '0.00 MT (Shortage)'}
                        </span>
                      </td>

                      {/* Dispatch Qty Input */}
                      <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>
                        {isItemFulfilled ? (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Complete</span>
                        ) : isItemPending ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', justifyContent: 'flex-end' }}>
                            <span style={{ 
                              fontSize: '0.72rem', 
                              fontWeight: '700', 
                              color: 'var(--cta-text)',
                              backgroundColor: 'var(--cta-bg)',
                              padding: '0.2rem 0.5rem',
                              borderRadius: 'var(--radius-sm)',
                              border: '1px solid var(--cta-border)'
                            }}>
                              ⏳ Pending ({remaining.toFixed(2)} MT)
                            </span>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', justifyContent: 'flex-end' }}>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              max={remaining}
                              value={state.dispatchQty !== undefined ? state.dispatchQty : ''}
                              onChange={(e) => handleQtyChange(idx, e.target.value)}
                              disabled={!state.selected || isAlreadyFullyDispatched}
                              placeholder="0.00"
                              className="input-field"
                              style={{ 
                                width: '82px', 
                                height: '32px', 
                                padding: '0.2rem 0.4rem', 
                                textAlign: 'right', 
                                fontWeight: '800',
                                borderColor: hasStockShortage ? 'var(--status-danger-text)' : state.selected ? 'var(--accent-primary)' : 'var(--border-color)',
                                backgroundColor: !state.selected ? 'var(--bg-surface-muted)' : 'var(--bg-input)'
                              }}
                            />
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>MT</span>
                            <button
                              type="button"
                              onClick={() => handleSetMaxQty(idx)}
                              disabled={isAlreadyFullyDispatched}
                              title="Set full remaining quantity"
                              style={{
                                border: '1px solid var(--border-color)',
                                background: 'transparent',
                                color: 'var(--accent-primary)',
                                fontSize: '0.68rem',
                                fontWeight: '800',
                                padding: '0.2rem 0.4rem',
                                borderRadius: 'var(--radius-sm)',
                                cursor: 'pointer'
                              }}
                            >
                              Max
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Validation Warnings */}
          {validationErrors.length > 0 && (
            <div style={{ padding: '0.6rem 0.8rem', backgroundColor: 'var(--status-danger-bg)', border: '1px solid var(--status-danger-border)', borderRadius: 'var(--radius-md)', fontSize: '0.78rem', color: 'var(--status-danger-text)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertTriangle size={16} color="var(--status-danger-text)" />
              <div>{validationErrors[0]}</div>
            </div>
          )}

          {/* Consignment Dispatch Outcome Summary */}
          {!isAlreadyFullyDispatched && hasSelectedItems && (
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              alignItems: 'center', 
              padding: '0.65rem 1rem', 
              backgroundColor: isOrderFullyFulfilledAfterThis ? 'var(--status-success-bg)' : 'var(--cta-bg)',
              border: `1px solid ${isOrderFullyFulfilledAfterThis ? 'var(--status-success-border)' : 'var(--cta-border)'}`,
              borderRadius: 'var(--radius-md)',
              fontSize: '0.82rem',
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Info size={16} color={isOrderFullyFulfilledAfterThis ? 'var(--status-success-text)' : 'var(--cta-text)'} />
                <span>
                  Outcome: <strong>{isOrderFullyFulfilledAfterThis ? 'Full Order Completion' : 'Partial Consignment Dispatch'}</strong>
                  {!isOrderFullyFulfilledAfterThis && (
                    <span style={{ color: 'var(--text-secondary)', marginLeft: '0.4rem' }}>
                      (Creating DO for ready portion only • <strong>{remainingAfterThisConsignment.toFixed(2)} MT</strong> will remain <strong>PENDING</strong> in Order Pipeline)
                    </span>
                  )}
                </span>
              </div>
              <div style={{ fontWeight: '800', color: isOrderFullyFulfilledAfterThis ? 'var(--status-success-text)' : 'var(--cta-text)' }}>
                {isOrderFullyFulfilledAfterThis ? '✅ Order Will Mark Completed' : '📦 DO for Ready Items • Rest Pending'}
              </div>
            </div>
          )}
        </div>

        {/* 3. Transport Logistics & Vehicle Inputs */}
        <div style={{ 
          border: '1px solid var(--border-color)', 
          borderRadius: 'var(--radius-md)', 
          padding: '1rem', 
          backgroundColor: 'var(--bg-card)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem'
        }}>
          <div style={{ fontSize: '0.86rem', fontWeight: '800', color: 'var(--accent-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Truck size={16} />
            <span>Consignment Transport &amp; Vehicle Clearance Details</span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
            {/* Vehicle Number */}
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ fontWeight: '700', fontSize: '0.78rem' }}>
                Vehicle / Truck Number *
              </label>
              <input
                type="text"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                placeholder="e.g. MH-04-EY-8840"
                className="input-field"
                style={{ fontWeight: '800', fontSize: '0.9rem', height: '38px' }}
                required
              />
            </div>

            {/* Transporter */}
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ fontWeight: '700', fontSize: '0.78rem' }}>
                Transporter Name
              </label>
              <input
                type="text"
                value={transporterName}
                onChange={(e) => setTransporterName(e.target.value)}
                placeholder="e.g. Steel Transport Logistics"
                className="input-field"
                style={{ fontSize: '0.85rem', height: '38px' }}
              />
            </div>

            {/* Driver Name */}
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ fontWeight: '700', fontSize: '0.78rem' }}>
                Driver Name
              </label>
              <input
                type="text"
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                placeholder="e.g. Ramesh Yadav"
                className="input-field"
                style={{ fontSize: '0.85rem', height: '38px' }}
              />
            </div>

            {/* Driver Phone */}
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ fontWeight: '700', fontSize: '0.78rem' }}>
                Driver Phone
              </label>
              <input
                type="text"
                value={driverPhone}
                onChange={(e) => setDriverPhone(e.target.value)}
                placeholder="e.g. +91 98210 55443"
                className="input-field"
                style={{ fontSize: '0.85rem', height: '38px' }}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            {/* E-Way Bill */}
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ fontWeight: '700', fontSize: '0.78rem' }}>
                E-Way Bill Number (Optional)
              </label>
              <input
                type="text"
                value={ewayBillNo}
                onChange={(e) => setEwayBillNo(e.target.value)}
                placeholder="Auto-generated if left blank"
                className="input-field"
                style={{ fontSize: '0.85rem', height: '36px' }}
              />
            </div>

            {/* Consignment Remarks */}
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ fontWeight: '700', fontSize: '0.78rem' }}>
                Gate Pass Remarks (Optional)
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder=""
                className="input-field"
                style={{ fontSize: '0.85rem', height: '36px' }}
              />
            </div>
          </div>
        </div>

        {/* 4. Past Consignments / Dispatch History Accordion */}
        {pastDispatches.length > 0 && (
          <div style={{ 
            border: '1px solid var(--border-color)', 
            borderRadius: 'var(--radius-md)', 
            overflow: 'hidden'
          }}>
            <button
              type="button"
              onClick={() => setShowHistory(!showHistory)}
              style={{
                width: '100%',
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--bg-input)',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                color: 'var(--text-primary)',
                fontWeight: '700',
                fontSize: '0.84rem',
                cursor: 'pointer'
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Clock size={15} color="var(--accent-primary)" />
                <span>Past Consignments Dispatched for this Order ({pastDispatches.length} Trips)</span>
              </span>
              {showHistory ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showHistory && (
              <div style={{ padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', backgroundColor: 'var(--bg-card)' }}>
                {pastDispatches.map((d, dIdx) => (
                  <div 
                    key={dIdx}
                    style={{
                      padding: '0.6rem 0.8rem',
                      border: '1px solid var(--border-color)',
                      borderRadius: 'var(--radius-sm)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      backgroundColor: 'var(--bg-surface-muted)',
                      fontSize: '0.8rem',
                      flexWrap: 'wrap',
                      gap: '0.5rem'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: '800', color: 'var(--accent-text)' }}>
                        {d.dispatchId} — Truck {d.vehicleDetails?.vehicleNo}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                        Date: {formatDate(d.dispatchedAt)} • {d.items?.length || 0} line item(s) • Total: <strong>{d.consignmentTotalMT} MT</strong> ({formatCurrency(d.consignmentTotalValue)})
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        Items: {(d.items || []).map(i => `${i.dispatchQty} MT ${i.name}`).join(', ')}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => generateDeliveryOrderPDF(order, d.vehicleDetails, d)}
                      className="btn btn-outline"
                      style={{ padding: '0.3rem 0.6rem', fontSize: '0.73rem', gap: '0.25rem', borderColor: 'var(--status-success-border)', color: 'var(--status-success-text)' }}
                    >
                      <Download size={13} />
                      <span>DO PDF</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </Modal>
  );
};
