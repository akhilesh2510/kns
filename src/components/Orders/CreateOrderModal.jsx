import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../UI/Modal';
import { useInventory } from '../../context/InventoryContext';
import { useOrders } from '../../context/OrderContext';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { getSheetsLedgerStock, checkSheetItemAvailability } from '../../utils/sheetsLedger';
import { formatCurrency, getOrderLineItemSKU, MAX_GST_LENGTH, sanitizeGstNumber } from '../../utils/formatters';
import { SearchableSelect } from '../UI/SearchableSelect';
import { MASTER_STATES, MASTER_REGISTRATION_TYPES } from '../../data/customerMasterData';
import { FormDropdown } from '../UI/FormDropdown';
import { RejectedBanner } from '../Approvals/RejectedBanner';
import './CreateOrderModal.css';
import { Plus, Trash2, ShoppingCart, AlertCircle, Calendar, MapPin, Calculator, QrCode, Lock, FileText, Edit3, ShieldCheck, Filter, RotateCcw, CheckCircle2, Building, Sparkles } from 'lucide-react';
import { AccessRestrictedBanner } from '../UI/AccessRestrictedAlert';

export const CREDIT_PERIOD_OPTIONS = [
  { value: 0, label: 'Immediate / Advance (0 Days)' },
  { value: 4, label: '4 Days Credit Period' },
  { value: 7, label: '7 Days Credit Period' },
  { value: 15, label: '15 Days Credit Period' },
  { value: 30, label: '30 Days Credit Period' },
  { value: 45, label: '45 Days Credit Period' },
  { value: 60, label: '60 Days Credit Period' },
  { value: 90, label: '90 Days Credit Period' }
];

export const STEEL_MATERIAL_TYPES = [
  'Hot Rolled (HR)',
  'Cold Rolled (CR)',
  'Galvanized Plain (GP)',
  'Hot Rolled Pickled & Oiled (HRPO)',
  'GPSP (Galvanized Plain Structural)',
  'GL (Galvalume)',
  'Chequered HR Coil'
];

export const STEEL_GRADES = [
  'IS 2062 E250BR',
  'IS 2062 E350BR',
  'IS 10578 GR 2',
  'IS 10748 GR 1',
  'IS 10748 GR 3',
  'IS 3502',
  'IS 513 CR 1',
  'IS 513 CR 2',
  'CRFH',
  'HRPO',
  '80 GSM',
  '120 GSM',
  '180 GSM',
  '275 GSM',
  'AZ-150'
];

// Steel density = 7.85 g/cm³ (7850 kg/m³)
// Calculates 1 Sheet weight in Metric Tons (MT)
export const calculateSingleSheetWeightMT = (tStr, wStr, lStr) => {
  const t = parseFloat(tStr) || 0; // mm
  const w = parseFloat(wStr) || 0; // mm
  const l = parseFloat(lStr) || 0; // mm
  if (t <= 0 || w <= 0 || l <= 0) return 0;
  return (t * w * l * 7.85) / 1000000000;
};

export const CreateOrderModal = ({ isOpen, onClose, onCreateOrder, onUpdateOrder, orderToEdit, rejectedOrder = null }) => {
  const { products, inwardLogs } = useInventory();
  const { orders = [], customers = [] } = useOrders();
  const { showToast, resubmitRejectedOrder } = useDb();
  const { currentUser, isAdmin, canInputOrders, showAccessRestricted } = useAuth();
  const isRejectedEditMode = Boolean(rejectedOrder);
  const [resubmitNotes, setResubmitNotes] = useState('');
  const [isResubmitting, setIsResubmitting] = useState(false);
  const requiresAdminApproval = !isAdmin;
  const isEditRestricted = Boolean(orderToEdit && !isAdmin && !isRejectedEditMode);
  const isCreateRestricted = Boolean(!orderToEdit && !isRejectedEditMode && !canInputOrders);
  const isActionRestricted = isEditRestricted || isCreateRestricted;

  // Compute live sheets ledger stock for real-time validation in modal
  const liveSheetsLedger = getSheetsLedgerStock(products, inwardLogs, orders, 'All');

  // Filter inventory items by category
  const coilProducts = products.filter(p => p.category === 'Coils' || p.coilNo);
  const sheetProducts = products.filter(p => p.category === 'Sheets');
  const slitCoilProducts = products.filter(p => p.category === 'Slit Coils');

  const [customerNumber, setCustomerNumber] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [state, setState] = useState('');
  const [country, setCountry] = useState('India');
  const [registrationType, setRegistrationType] = useState('Regular');
  const [creditPeriodDays, setCreditPeriodDays] = useState(30);
  const [remarks, setRemarks] = useState('');

  // Quick filters for master data
  const [filterState, setFilterState] = useState('');
  const [filterRegType, setFilterRegType] = useState('');

  // Filter master customers by active filter criteria
  const filteredCustomers = useMemo(() => {
    return (customers || []).filter(c => {
      if (filterState && c.state !== filterState) return false;
      if (filterRegType && c.registrationType !== filterRegType) return false;
      return true;
    });
  }, [customers, filterState, filterRegType]);

  // Options for SearchableSelect (Code & Name)
  const customerCodeOptions = useMemo(() => {
    return filteredCustomers.map(c => ({
      value: c.customerNumber || c.customerCode,
      label: c.customerNumber || c.customerCode,
      customerCode: c.customerCode || c.customerNumber,
      customerName: c.customerName,
      state: c.state,
      registrationType: c.registrationType,
      gstin: c.gstNumber || c.gstin,
      subLabel: `${c.customerName} (${c.state || 'India'})`,
      raw: c
    }));
  }, [filteredCustomers]);

  const customerNameOptions = useMemo(() => {
    return filteredCustomers.map(c => ({
      value: c.customerName,
      label: c.customerName,
      customerCode: c.customerCode || c.customerNumber,
      customerName: c.customerName,
      state: c.state,
      registrationType: c.registrationType,
      gstin: c.gstNumber || c.gstin,
      subLabel: `${c.customerNumber || c.customerCode} • ${c.state || ''} • GST: ${c.gstNumber || c.gstin || 'Unreg'}`,
      raw: c
    }));
  }, [filteredCustomers]);

  // Identified master record match
  const matchedMasterCustomer = useMemo(() => {
    if (!customerNumber && !customerName) return null;
    const numClean = (customerNumber || '').trim().toUpperCase();
    const nameClean = (customerName || '').trim().toLowerCase();
    return (customers || []).find(c => 
      (numClean && (String(c.customerNumber || '').trim().toUpperCase() === numClean || String(c.customerCode || '').trim().toUpperCase() === numClean)) ||
      (nameClean && String(c.customerName || '').trim().toLowerCase() === nameClean)
    ) || null;
  }, [customers, customerNumber, customerName]);

  // Apply full master customer record
  const applyCustomerRecord = (cust) => {
    if (!cust) return;
    const code = cust.customerCode || cust.customerNumber || '';
    const name = cust.customerName || '';
    const gst = cust.gstNumber || cust.gstin || '';
    const addr = cust.billingAddress || cust.address || '';
    const shipAddr = cust.shippingAddress || addr;
    const custState = cust.state || '';
    const custCountry = cust.country || 'India';
    const regType = cust.registrationType || (gst ? 'Regular' : 'Unregistered/Consumer');

    setCustomerNumber(code);
    setCustomerName(name);
    setGstNumber(sanitizeGstNumber(gst));
    setBillingAddress(addr);
    setShippingAddress(shipAddr);
    setState(custState);
    setCountry(custCountry);
    setRegistrationType(regType);

    if (cust.customerPhone) setCustomerPhone(cust.customerPhone);
    if (cust.customerEmail) setCustomerEmail(cust.customerEmail);
    if (cust.creditPeriodDays !== undefined && cust.creditPeriodDays !== null) {
      setCreditPeriodDays(cust.creditPeriodDays);
    }
  };

  const handleCustomerCodeSelect = (val, opt) => {
    setCustomerNumber(val || '');
    if (opt?.raw) {
      applyCustomerRecord(opt.raw);
      return;
    }
    if (!val) return;
    const match = (customers || []).find(c => 
      String(c.customerCode || c.customerNumber || '').trim().toUpperCase() === String(val).trim().toUpperCase()
    );
    if (match) applyCustomerRecord(match);
  };

  const handleCustomerNameSelect = (val, opt) => {
    setCustomerName(val || '');
    if (opt?.raw) {
      applyCustomerRecord(opt.raw);
      return;
    }
    if (!val) return;
    const match = (customers || []).find(c => 
      String(c.customerName || '').trim().toLowerCase() === String(val).trim().toLowerCase()
    );
    if (match) applyCustomerRecord(match);
  };

  const handleClearCustomer = () => {
    setCustomerNumber('');
    setCustomerName('');
    setGstNumber('');
    setBillingAddress('');
    setShippingAddress('');
    setState('');
    setCountry('India');
    setRegistrationType('Regular');
    setCustomerPhone('');
    setCustomerEmail('');
  };

  const createEmptyOrderItem = (type = 'Coils') => ({
    orderType: type, // 'Coils', 'Sheets', 'Slit Coils'
    materialType: '',
    grade: '',
    productId: '',
    coilNo: '',
    thickness: '',
    width: '',
    length: '',
    pieces: '',
    quantity: '',
    basicRate: '',
    loadingExpense: '',
    freight: ''
  });

  const [orderItems, setOrderItems] = useState([
    createEmptyOrderItem('Coils')
  ]);

  useEffect(() => {
    if (isOpen) {
      const sourceOrder = orderToEdit || (rejectedOrder ? rejectedOrder.orderData : null);
      setResubmitNotes('');
      if (sourceOrder) {
        setCustomerNumber(sourceOrder.customerNumber || sourceOrder.customerCode || '');
        setCustomerName(sourceOrder.customerName || '');
        setGstNumber(sanitizeGstNumber(sourceOrder.gstNumber || ''));
        setCustomerEmail(sourceOrder.customerEmail || '');
        setCustomerPhone(sourceOrder.customerPhone || '');
        setBillingAddress(sourceOrder.billingAddress || '');
        setShippingAddress(sourceOrder.shippingAddress || '');
        setState(sourceOrder.state || '');
        setCountry(sourceOrder.country || 'India');
        setRegistrationType(sourceOrder.registrationType || 'Regular');
        setCreditPeriodDays(sourceOrder.creditPeriodDays !== undefined && sourceOrder.creditPeriodDays !== null ? sourceOrder.creditPeriodDays : 30);
        setRemarks(sourceOrder.remarks || sourceOrder.notes || '');
        if (sourceOrder.items && sourceOrder.items.length > 0) {
          setOrderItems(sourceOrder.items.map(i => ({
            orderType: i.orderType || 'Coils',
            materialType: i.materialType || '',
            grade: i.grade || '',
            productId: i.productId || '',
            coilNo: i.coilNo || '',
            thickness: i.thickness || '',
            width: i.width || '',
            length: i.length || '',
            pieces: i.pieces !== undefined && i.pieces !== null ? i.pieces : '',
            quantity: i.quantity !== undefined && i.quantity !== null ? i.quantity : (i.quantityMT !== undefined ? i.quantityMT : ''),
            basicRate: i.basicRate !== undefined && i.basicRate !== null ? i.basicRate : '',
            loadingExpense: i.loadingExpense !== undefined && i.loadingExpense !== null ? i.loadingExpense : '',
            freight: i.freight !== undefined && i.freight !== null ? i.freight : ''
          })));
        }
      } else {
        handleClearCustomer();
        setFilterState('');
        setFilterRegType('');
        setCreditPeriodDays(30);
        setRemarks('');
        setOrderItems([
          createEmptyOrderItem('Coils')
        ]);
      }
    }
  }, [isOpen, orderToEdit, rejectedOrder]);

  const handleAddItemRow = (type = 'Coils') => {
    setOrderItems(prev => [
      ...prev,
      createEmptyOrderItem(type)
    ]);
  };

  const handleRemoveItemRow = (index) => {
    setOrderItems(prev => prev.filter((_, i) => i !== index));
  };

  const handleItemChange = (index, field, value) => {
    setOrderItems(prev => prev.map((item, i) => {
      if (i === index) {
        const updated = { ...item, [field]: value };

        // Handle Order Type Change - do not inject standard values
        if (field === 'orderType') {
          updated.orderType = value;
        }

        // INTER-CALCULATION FOR CUT SHEETS: PIECES <--> WEIGHT (MT)
        if (updated.orderType === 'Sheets') {
          const singleWtMT = calculateSingleSheetWeightMT(updated.thickness, updated.width, updated.length);

          if (field === 'pieces') {
            const pcs = parseInt(value) || 0;
            if (singleWtMT > 0 && pcs > 0) {
              updated.quantity = parseFloat((pcs * singleWtMT).toFixed(3));
            } else if (!value) {
              updated.quantity = '';
            }
          } else if (field === 'quantity') {
            const qtyMT = parseFloat(value) || 0;
            if (singleWtMT > 0 && qtyMT > 0) {
              updated.pieces = Math.round(qtyMT / singleWtMT);
            } else if (!value) {
              updated.pieces = '';
            }
          } else if (field === 'thickness' || field === 'width' || field === 'length') {
            const pcs = parseInt(updated.pieces) || 0;
            if (pcs > 0 && singleWtMT > 0) {
              updated.quantity = parseFloat((pcs * singleWtMT).toFixed(3));
            }
          }
        }

        // Handle Product ID or Typed Coil No Lookup for Coils
        if (field === 'productId' || field === 'coilNo') {
          let matchedProd = null;
          if (field === 'productId') {
            matchedProd = products.find(p => p.id === value);
          } else if (field === 'coilNo') {
            const query = (value || '').trim().toLowerCase();
            if (query) {
              matchedProd = products.find(p => 
                (p.coilNo && p.coilNo.toLowerCase() === query) || 
                (p.sku && p.sku.toLowerCase() === query)
              );
            }
          }

          if (matchedProd) {
            updated.productId = matchedProd.id;
            if (field !== 'coilNo' && matchedProd.coilNo) {
              updated.coilNo = matchedProd.coilNo;
            }
            if (matchedProd.unitPrice !== undefined) {
              updated.basicRate = matchedProd.unitPrice;
            }
            if (matchedProd.grade) {
              updated.grade = matchedProd.grade;
            }
            if (matchedProd.materialType) {
              updated.materialType = matchedProd.materialType;
            }

            if (matchedProd.quantity !== undefined && matchedProd.quantity !== null) {
              updated.quantity = matchedProd.quantity;
            }

            const sizeParts = (matchedProd.size || '').split('x');
            if (sizeParts.length >= 2) {
              updated.thickness = sizeParts[0].trim();
              updated.width = sizeParts[1].trim();
            }
          } else if (field === 'coilNo' && !value.trim()) {
            updated.productId = '';
          }
        }

        return updated;
      }
      return item;
    }));
  };

  // Line item detail calculations
  const itemsWithDetails = orderItems.map(item => {
    const p = products.find(prod => prod.id === item.productId) || {};
    const maxQty = p.quantity || 0;
    const requestedQty = parseFloat(item.quantity) || 0;
    const basicRate = parseFloat(item.basicRate) || 0;
    const loadingExpense = parseFloat(item.loadingExpense) || 0;
    const freight = parseFloat(item.freight) || 0;

    const netDeliveredRate = basicRate + loadingExpense + freight;
    const lineTotal = requestedQty * netDeliveredRate;

    const specName = [
      item.materialType,
      item.orderType !== 'Coils' ? item.orderType : 'Coil',
      item.grade ? `(${item.grade})` : ''
    ].filter(Boolean).join(' ');

    const assignedSKU = (p.sku && p.category === item.orderType)
      ? p.sku
      : getOrderLineItemSKU(item);

    return {
      ...item,
      name: p.name || specName || item.orderType || 'Steel Order Item',
      sku: assignedSKU,
      requestedQty,
      maxAvailable: maxQty,
      basicRate,
      loadingExpense,
      freight,
      netDeliveredRate,
      lineTotal,
      isOutOfStock: maxQty === 0 && !!item.productId
    };
  });

  const totalBasicAmount = itemsWithDetails.reduce((sum, i) => sum + (i.requestedQty * i.basicRate), 0);
  const totalLoadingAmount = itemsWithDetails.reduce((sum, i) => sum + (i.requestedQty * i.loadingExpense), 0);
  const totalFreightAmount = itemsWithDetails.reduce((sum, i) => sum + (i.requestedQty * i.freight), 0);
  const grandTotal = itemsWithDetails.reduce((sum, i) => sum + i.lineTotal, 0);

  const parsedCreditDays = parseInt(creditPeriodDays);
  const validCreditDays = isNaN(parsedCreditDays) ? 0 : parsedCreditDays;
  const calculatedDueDate = validCreditDays === 0 ? new Date().toISOString() : new Date(Date.now() + validCreditDays * 86400000).toISOString();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!customerName.trim()) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please enter Customer / Dealer Name.'
      });
      return;
    }
    if (!billingAddress.trim()) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please enter Billing Address.'
      });
      return;
    }
    if (!shippingAddress.trim()) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please enter Ship To Delivery Address.'
      });
      return;
    }
    if (itemsWithDetails.length === 0) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please add at least one order line item.'
      });
      return;
    }

    const payload = {
      customerNumber: customerNumber.trim().toUpperCase(),
      customerCode: customerNumber.trim().toUpperCase(),
      customerName: customerName.trim(),
      gstNumber: sanitizeGstNumber(gstNumber),
      customerEmail,
      customerPhone,
      billingAddress,
      shippingAddress,
      state: state.trim(),
      country: country.trim() || 'India',
      registrationType: registrationType.trim() || 'Regular',
      creditPeriodDays: validCreditDays,
      dueDate: calculatedDueDate,
      remarks: remarks.trim(),
      notes: remarks.trim(),
      status: (!orderToEdit && requiresAdminApproval) ? 'Pending Approval' : (orderToEdit ? orderToEdit.status : undefined),
      approvalStatus: (!orderToEdit && requiresAdminApproval) ? 'Pending Approval' : 'Approved',
      submittedBy: {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role,
        at: new Date().toISOString()
      },
      items: itemsWithDetails.map(i => ({
        orderType: i.orderType,
        materialType: i.materialType,
        grade: i.grade,
        productId: i.productId,
        name: i.name,
        sku: i.sku,
        coilNo: i.coilNo,
        thickness: i.thickness,
        width: i.width,
        length: i.length,
        pieces: i.pieces,
        quantity: i.requestedQty,
        basicRate: i.basicRate,
        loadingExpense: i.loadingExpense,
        freight: i.freight,
        unitPrice: i.netDeliveredRate
      })),
      totalAmount: grandTotal
    };

    if (isActionRestricted) {
      showAccessRestricted(
        orderToEdit
          ? 'Access Restricted: Only Administrators can edit existing Order Data.'
          : 'Access Restricted: Only Sales and Admin can create new Sale Orders.'
      );
      return;
    }

    if (isRejectedEditMode && rejectedOrder) {
      setIsResubmitting(true);
      try {
        const res = await resubmitRejectedOrder(rejectedOrder.rejectedId, {
            ...(rejectedOrder.orderData || {}),
            ...payload,
            orderId: rejectedOrder.referenceId,
            id: rejectedOrder.referenceId,
          }, { notes: resubmitNotes.trim() });
        if (res && res.success) {
          onClose();
        }
      } finally {
        setIsResubmitting(false);
      }
      return;
    }

    if (orderToEdit && onUpdateOrder) {
      onUpdateOrder(orderToEdit.id, payload);
    } else {
      onCreateOrder(payload, currentUser);
    }

    if (requiresAdminApproval) {
      showToast({
        type: 'info',
        collection: 'orders',
        title: 'Sale Order Submitted for Approval',
        message: 'Sale Order recorded! Sent to Admin for review & approval before processing.'
      });
    }

    onClose();
  };

  const modalTitle = isRejectedEditMode
    ? `Edit & Resubmit Rejected Sale Order (${rejectedOrder.referenceId})`
    : orderToEdit 
    ? `Edit Dealer Order (${orderToEdit.id})` 
    : requiresAdminApproval
    ? "Create Sale Order (Submit for Admin Approval)"
    : "Create Order (Admin Direct Mode)";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      maxWidth="960px"
      className="create-order-modal-container"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary" disabled={isResubmitting}>
            Cancel
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={isActionRestricted || isResubmitting}
            className={`btn ${isActionRestricted ? 'btn-danger' : isRejectedEditMode ? 'btn-primary' : requiresAdminApproval ? 'btn-warning' : 'btn-cta'}`}
            style={{
              ...(isActionRestricted ? { opacity: 0.5, cursor: 'not-allowed' } : {})
            }}
            title={isActionRestricted ? (orderToEdit ? 'Access Restricted: Only Admin can edit orders' : 'Access Restricted: Only Sales & Admin can create Sale Orders') : ''}
          >
            {orderToEdit ? <Edit3 size={16} /> : <ShoppingCart size={16} />}
            <span>
              {isRejectedEditMode
                ? (isResubmitting ? 'Resubmitting...' : 'Resubmit for Admin Approval')
                : orderToEdit 
                ? 'Save Order Changes' 
                : requiresAdminApproval
                ? 'Submit Sale Order for Admin Approval' 
                : 'Generate & Place Order'}
            </span>
          </button>
        </>
      }
    >
      {isRejectedEditMode && (
        <RejectedBanner
          rejectedOrder={rejectedOrder}
          resubmitNotes={resubmitNotes}
          onChangeNotes={setResubmitNotes}
        />
      )}
      {isActionRestricted && (
        <div style={{ marginBottom: '1.25rem' }}>
          <AccessRestrictedBanner
            customText={
              orderToEdit
                ? 'Access Restricted: Only Administrators can edit existing order data.'
                : 'Access Restricted: Only Sales and Administrators can create Sale Orders.'
            }
          />
        </div>
      )}
      {/* DATALIST FOR COIL NUMBER AUTO-COMPLETE */}
      <datalist id="available-coils-list">
        {coilProducts.map(p => (
          <option key={p.id} value={p.coilNo || `K-${p.sku}`} />
        ))}
      </datalist>

      <form style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Role Notice Banner */}
        {requiresAdminApproval && !isActionRestricted && (
          <div style={{
            padding: '0.8rem 1.1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--cta-bg)',
            border: '1px solid var(--cta-border)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            fontSize: '0.82rem',
            color: 'var(--cta-text)',
            lineHeight: 1.4
          }}>
            <AlertCircle size={20} color="var(--cta-text)" style={{ flexShrink: 0 }} />
            <div>
              <strong>{currentUser.role} Sale Order Entry:</strong> Submitting this Sale Order will route it directly to <strong>Admin for review &amp; approval</strong> before moving into production &amp; dispatch.
            </div>
          </div>
        )}

        {isAdmin && (
          <div style={{
            padding: '0.65rem 1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--bg-subtle-border)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.6rem',
            fontSize: '0.8rem',
            color: 'var(--accent-text)',
            fontWeight: '600'
          }}>
            <ShieldCheck size={16} color="var(--accent-text)" style={{ flexShrink: 0 }} />
            <span>Admin Direct Entry: Full operational authority. Order will be placed directly into active pipeline.</span>
          </div>
        )}

        {/* SECTION 1: CUSTOMER & DEALER DELIVERY INFORMATION (EXCEL MASTER DATA INTEGRATED) */}
        <div className="create-order-card">
          <div className="create-order-section-header">
            <h4 className="create-order-section-title">
              <Building size={16} /> 1. Customer &amp; Delivery Information
            </h4>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--accent-text)', fontWeight: '700', backgroundColor: 'var(--bg-subtle)', padding: '0.2rem 0.55rem', borderRadius: 'var(--radius-sm)', border: '1px solid var(--bg-subtle-border)' }}>
                Auto-fills GST, State &amp; Address
              </span>
            </div>
          </div>

          {/* Quick Filter Bar (Filter by State or Registration Type) */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.6rem',
            padding: '0.55rem 0.85rem',
            borderRadius: 'var(--radius-md, 8px)',
            backgroundColor: 'var(--bg-card, #292F35)',
            border: '1px solid var(--border-color)',
            marginBottom: '0.25rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.78rem' }}>
              <span style={{ fontWeight: '700', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Filter size={14} color="var(--accent-primary)" /> Filter Master Records:
              </span>
              
              {/* State Filter */}
              <div style={{ width: '165px' }}>
                <FormDropdown
                  value={filterState}
                  onChange={(val) => setFilterState(val)}
                  options={[{ value: '', label: `All States (${MASTER_STATES.length})` }, ...MASTER_STATES]}
                  placeholder={`All States (${MASTER_STATES.length})`}
                  searchable={true}
                  searchPlaceholder="Filter state..."
                  ariaLabel="Filter by State"
                  style={{ height: '32px', fontSize: '0.78rem' }}
                />
              </div>

              {/* Registration Type Filter */}
              <div style={{ width: '185px' }}>
                <FormDropdown
                  value={filterRegType}
                  onChange={(val) => setFilterRegType(val)}
                  options={[{ value: '', label: 'All Registration Types' }, ...MASTER_REGISTRATION_TYPES]}
                  placeholder="All Registration Types"
                  searchable={false}
                  ariaLabel="Filter by Registration Type"
                  style={{ height: '32px', fontSize: '0.78rem' }}
                />
              </div>

              {(filterState || filterRegType) && (
                <button
                  type="button"
                  onClick={() => { setFilterState(''); setFilterRegType(''); }}
                  className="btn btn-secondary"
                  style={{ height: '32px', padding: '0 0.6rem', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <RotateCcw size={12} /> Clear Filter
                </button>
              )}
            </div>

            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
              {filteredCustomers.length === customers.length ? (
                <>
                  Showing All <strong style={{ color: 'var(--accent-text)' }}>{customers.length}</strong> Records
                </>
              ) : (
                <>
                  Showing <strong style={{ color: 'var(--accent-text)' }}>{filteredCustomers.length}</strong> of {customers.length} Records
                </>
              )}
            </div>
          </div>

          {/* Active Matched Customer Banner */}
          {matchedMasterCustomer && (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.55rem 0.85rem',
              borderRadius: 'var(--radius-md, 8px)',
              backgroundColor: 'var(--bg-subtle, rgba(229, 139, 42, 0.14))',
              border: '1px solid var(--bg-subtle-border, rgba(245, 185, 92, 0.38))',
              fontSize: '0.78rem',
              flexWrap: 'wrap',
              gap: '0.5rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <CheckCircle2 size={16} color="var(--status-success-text)" />
                <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                  Selected Master Customer:
                </span>
                <span className="create-order-mono" style={{ fontWeight: '800', color: 'var(--accent-text)' }}>
                  {matchedMasterCustomer.customerCode || matchedMasterCustomer.customerNumber}
                </span>
                <span style={{ color: 'var(--text-primary)', fontWeight: '700' }}>
                  {matchedMasterCustomer.customerName}
                </span>
                {matchedMasterCustomer.state && (
                  <span className="badge badge-info" style={{ fontSize: '0.7rem', padding: '0.12rem 0.45rem' }}>
                    {matchedMasterCustomer.state}
                  </span>
                )}
                {matchedMasterCustomer.registrationType && (
                  <span className="badge badge-neutral" style={{ fontSize: '0.7rem', padding: '0.12rem 0.45rem' }}>
                    {matchedMasterCustomer.registrationType}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleClearCustomer}
                className="btn btn-secondary"
                style={{ padding: '0.2rem 0.55rem', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                title="Clear selected customer"
              >
                <RotateCcw size={12} /> Clear Selection
              </button>
            </div>
          )}

          {/* Primary Customer Selection Row: Code, Name, GST */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', alignItems: 'start' }}>
            {/* Customer Number / Code */}
            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">Customer Code / ID</span>
                <span className="create-order-label-helper">Searchable (849 Codes)</span>
              </label>
              <SearchableSelect
                options={customerCodeOptions}
                value={customerNumber}
                onChange={handleCustomerCodeSelect}
                placeholder="Search Code (e.g. C-10001)..."
                inputStyle={{ fontWeight: '800', fontFamily: 'monospace', textTransform: 'uppercase' }}
                ariaLabel="Customer Code"
              />
            </div>

            {/* Customer / Dealer Name */}
            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">
                  Customer / Dealer Name <span className="create-order-required-star">*</span>
                </span>
                <span className="create-order-label-helper">Searchable (849 Names)</span>
              </label>
              <SearchableSelect
                options={customerNameOptions}
                value={customerName}
                onChange={handleCustomerNameSelect}
                placeholder="Search Dealer / Company Name..."
                required
                inputStyle={{ fontWeight: '700' }}
                ariaLabel="Customer Name"
              />
            </div>

            {/* GST Number */}
            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">GSTIN / UIN Number</span>
                <span className="create-order-label-helper">({gstNumber.length}/{MAX_GST_LENGTH})</span>
              </label>
              <input
                type="text"
                maxLength={MAX_GST_LENGTH}
                value={gstNumber}
                onChange={(e) => setGstNumber(sanitizeGstNumber(e.target.value))}
                placeholder="15-char GSTIN or PAN"
                className="create-order-input create-order-mono"
                style={{ textTransform: 'uppercase' }}
              />
            </div>
          </div>

          {/* State, Country & Registration Type Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', alignItems: 'start' }}>
            {/* State / UT */}
            <div className="create-order-field-group">
              <label className="create-order-label" htmlFor="order-state-select">
                <span className="create-order-label-text">
                  State / UT <span className="create-order-required-star">*</span>
                </span>
                <span className="create-order-label-helper">37 States &amp; UTs</span>
              </label>
              <FormDropdown
                id="order-state-select"
                name="state"
                value={state}
                onChange={(val) => setState(val)}
                options={MASTER_STATES}
                placeholder="Select State / UT"
                searchable={true}
                searchPlaceholder="Search State / UT..."
                required={true}
                ariaLabel="State / UT"
              />
            </div>

            {/* Country */}
            <div className="create-order-field-group">
              <label className="create-order-label" htmlFor="order-country-input">
                <span className="create-order-label-text">Country</span>
                <span className="create-order-label-helper">Default: India</span>
              </label>
              <input
                id="order-country-input"
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="create-order-input"
                placeholder="India"
              />
            </div>

            {/* Registration Type */}
            <div className="create-order-field-group">
              <label className="create-order-label" htmlFor="order-reg-type-select">
                <span className="create-order-label-text">GST Registration Type</span>
                <span className="create-order-label-helper">Tax Category</span>
              </label>
              <FormDropdown
                id="order-reg-type-select"
                name="registrationType"
                value={registrationType}
                onChange={(val) => setRegistrationType(val)}
                options={MASTER_REGISTRATION_TYPES}
                placeholder="Select Registration Type"
                searchable={false}
                ariaLabel="GST Registration Type"
              />
            </div>
          </div>

          {/* Contact & Credit Period Grid */}
          <div className="create-order-grid-customer" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', alignItems: 'start' }}>
            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">Phone / Mobile No</span>
                <span className="create-order-label-helper">Direct Contact</span>
              </label>
              <input
                type="text"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="e.g. +91 98765 43210"
                className="create-order-input"
              />
            </div>

            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">Email Address</span>
                <span className="create-order-label-helper">Invoice Dispatch</span>
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="dealer@company.com"
                className="create-order-input"
              />
            </div>

            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">
                  Dealer Credit Period <span className="create-order-required-star">*</span>
                </span>
                <span className="create-order-label-helper">Payment Term</span>
              </label>
              <FormDropdown
                value={creditPeriodDays}
                onChange={(val) => setCreditPeriodDays(val)}
                options={CREDIT_PERIOD_OPTIONS}
                placeholder="Select Credit Period"
                searchable={false}
                ariaLabel="Dealer Credit Period"
              />
            </div>
          </div>

          {/* Billing & Shipping Address Grid */}
          <div className="create-order-grid-addresses" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1rem', marginTop: '0.25rem' }}>
            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">
                  Registered Billing Address <span className="create-order-required-star">*</span>
                </span>
                <span className="create-order-label-helper">GST Office</span>
              </label>
              <textarea
                rows="2"
                value={billingAddress}
                onChange={(e) => setBillingAddress(e.target.value)}
                placeholder="Dealer registered GST office address"
                className="create-order-textarea"
                required
              />
            </div>

            <div className="create-order-field-group">
              <label className="create-order-label">
                <span className="create-order-label-text">
                  Ship To Delivery Address <span className="create-order-required-star">*</span>
                </span>
                <span className="create-order-label-helper">Factory / Site</span>
              </label>
              <textarea
                rows="2"
                value={shippingAddress}
                onChange={(e) => setShippingAddress(e.target.value)}
                placeholder="Factory or construction project delivery site address"
                className="create-order-textarea"
                required
              />
            </div>
          </div>
        </div>

        {/* SECTION 2: ORDER LINE ITEMS SECTION */}
        <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1.1rem' }}>
          <div className="create-order-section-header" style={{ marginBottom: '0.85rem' }}>
            <h4 className="create-order-section-title">
              <ShoppingCart size={16} /> 2. Order Line Items (Coils, Sheets, Slit Coils)
            </h4>

            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => handleAddItemRow('Coils')}
                className="btn btn-secondary"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
              >
                + Add Coil
              </button>
              <button
                type="button"
                onClick={() => handleAddItemRow('Sheets')}
                className="btn btn-secondary"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
              >
                + Add Sheets
              </button>
              <button
                type="button"
                onClick={() => handleAddItemRow('Slit Coils')}
                className="btn btn-secondary"
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem', fontWeight: '700' }}
              >
                + Add Slit Coil
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {orderItems.map((item, index) => {
              const details = itemsWithDetails[index] || {};
              const isCoil = item.orderType === 'Coils';
              const isSheet = item.orderType === 'Sheets';
              const isSlitCoil = item.orderType === 'Slit Coils';

              return (
                <div 
                  key={index}
                  className="create-order-item-card"
                >
                  {/* Item Category Header & Remove Action */}
                  <div className="create-order-item-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <label className="create-order-label" style={{ margin: 0, textTransform: 'none', fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                        <span className="create-order-label-text" style={{ fontWeight: '700' }}>
                          Item #{index + 1} Type:
                        </span>
                      </label>
                      <div style={{ width: '150px' }}>
                        <FormDropdown
                          value={item.orderType}
                          onChange={(val) => handleItemChange(index, 'orderType', val)}
                          options={[
                            { value: 'Coils', label: 'Steel Coil' },
                            { value: 'Sheets', label: 'Cut Sheet' },
                            { value: 'Slit Coils', label: 'Slit Coil' }
                          ]}
                          searchable={false}
                          ariaLabel={`Item #${index + 1} Type`}
                        />
                      </div>
                    </div>

                    {orderItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveItemRow(index)}
                        className="btn btn-danger"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', fontWeight: '700' }}
                        title="Remove Line Item"
                      >
                        <Trash2 size={14} /> Remove Item
                      </button>
                    )}
                  </div>

                  {/* ITEM SPECIFICATION ROWS WITH UNIFORM 1rem SPACING */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    {/* ROW 1: CORE SPECIFICATIONS */}
                    <div className="create-order-item-specs" style={{ 
                      display: 'flex', 
                      flexWrap: 'wrap',
                      gap: '1rem',
                      alignItems: 'start'
                    }}>
                      {/* IF COIL: TYPE/SELECT COIL NO */}
                      {isCoil && (
                        <div className="create-order-field-group" style={{ flex: '2 1 200px' }}>
                          <label className="create-order-label">
                            <span className="create-order-label-text">Select Coil No {item.productId ? '🔒' : ''}</span>
                            <span className="create-order-label-helper">Inventory Tag</span>
                          </label>
                          <input
                            type="text"
                            list="available-coils-list"
                            value={item.coilNo || ''}
                            onChange={(e) => handleItemChange(index, 'coilNo', e.target.value)}
                            placeholder="e.g. K-3183"
                            className="create-order-input create-order-mono"
                            style={{ color: 'var(--accent-primary)', fontWeight: '700' }}
                          />
                        </div>
                      )}

                      {/* MATERIAL TYPE DROPDOWN (FOR ALL ITEM TYPES) */}
                      <div className="create-order-field-group" style={{ flex: '2 1 200px' }}>
                        <label className="create-order-label">
                          <span className="create-order-label-text">Material Type</span>
                          <span className="create-order-label-helper">HR / CR / GP</span>
                        </label>
                        <FormDropdown
                          value={item.materialType || ''}
                          onChange={(val) => handleItemChange(index, 'materialType', val)}
                          options={STEEL_MATERIAL_TYPES}
                          placeholder="-- Select Material Type --"
                          searchable={false}
                          ariaLabel="Material Type"
                        />
                      </div>

                      {/* STEEL GRADE DROPDOWN (FOR ALL ITEM TYPES) */}
                      <div className="create-order-field-group" style={{ flex: '1.8 1 180px' }}>
                        <label className="create-order-label">
                          <span className="create-order-label-text">Steel Grade</span>
                          <span className="create-order-label-helper">IS Spec</span>
                        </label>
                        <FormDropdown
                          value={item.grade || ''}
                          onChange={(val) => handleItemChange(index, 'grade', val)}
                          options={STEEL_GRADES}
                          placeholder="-- Select Steel Grade --"
                          searchable={false}
                          ariaLabel="Steel Grade"
                        />
                      </div>

                      {/* Thickness (mm) */}
                      <div className="create-order-field-group" style={{ flex: '1 1 110px' }}>
                        <label className="create-order-label">
                          <span className="create-order-label-text">Thickness {isCoil && item.productId ? '🔒' : '(mm)'}</span>
                        </label>
                        <input
                          type="text"
                          value={item.thickness || ''}
                          onChange={(e) => handleItemChange(index, 'thickness', e.target.value)}
                          disabled={isCoil && !!item.productId}
                          readOnly={isCoil && !!item.productId}
                          placeholder="e.g. 1.2"
                          className="create-order-input"
                          style={{
                            ...(isCoil && item.productId ? { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)', fontWeight: '700', cursor: 'not-allowed' } : {})
                          }}
                        />
                      </div>

                      {/* Width (mm) */}
                      <div className="create-order-field-group" style={{ flex: '1 1 110px' }}>
                        <label className="create-order-label">
                          <span className="create-order-label-text">Width {isCoil && item.productId ? '🔒' : '(mm)'}</span>
                        </label>
                        <input
                          type="text"
                          value={item.width || ''}
                          onChange={(e) => handleItemChange(index, 'width', e.target.value)}
                          disabled={isCoil && !!item.productId}
                          readOnly={isCoil && !!item.productId}
                          placeholder="e.g. 1250"
                          className="create-order-input"
                          style={{
                            ...(isCoil && item.productId ? { backgroundColor: 'var(--bg-subtle)', color: 'var(--text-primary)', fontWeight: '700', cursor: 'not-allowed' } : {})
                          }}
                        />
                      </div>

                      {/* Length (mm) for Cut Sheets */}
                      {isSheet && (
                        <div className="create-order-field-group" style={{ flex: '1 1 110px' }}>
                          <label className="create-order-label">
                            <span className="create-order-label-text">Length (mm)</span>
                          </label>
                          <input
                            type="text"
                            value={item.length || ''}
                            onChange={(e) => handleItemChange(index, 'length', e.target.value)}
                            placeholder="e.g. 2500"
                            className="create-order-input"
                          />
                        </div>
                      )}

                      {/* Weight (MT) FOR SLIT COIL & STEEL COIL */}
                      {(isCoil || isSlitCoil) && (
                        <div className="create-order-field-group" style={{ flex: '1.2 1 130px' }}>
                          <label className="create-order-label">
                            <span className="create-order-label-text">Weight (MT) {isCoil && item.productId ? '🔒' : ''}</span>
                          </label>
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            value={item.quantity !== undefined ? item.quantity : ''}
                            onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                            disabled={isCoil && !!item.productId}
                            readOnly={isCoil && !!item.productId}
                            placeholder="e.g. 21.5"
                            className="create-order-input"
                            style={{
                              ...(isCoil && item.productId ? { 
                                backgroundColor: 'var(--status-success-bg)', 
                                color: 'var(--status-success-text)', 
                                fontWeight: '800', 
                                cursor: 'not-allowed',
                                border: '1px solid var(--status-success-border)' 
                              } : { fontWeight: '800' })
                            }}
                          />
                        </div>
                      )}
                    </div>

                    {/* ROW 2: FOR CUT SHEETS ONLY (NO. OF PIECES & WEIGHT MT IN BALANCED HORIZONTAL ROW) */}
                    {isSheet && (
                      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                        <div className="create-order-field-group" style={{ width: '180px' }}>
                          <label className="create-order-label">
                            <span className="create-order-label-text" style={{ color: 'var(--accent-primary)' }}>No. of Pieces</span>
                          </label>
                          <input
                            type="number"
                            min="1"
                            value={item.pieces || ''}
                            onChange={(e) => handleItemChange(index, 'pieces', e.target.value)}
                            placeholder="e.g. 100"
                            className="create-order-input"
                            style={{ fontWeight: '800', color: 'var(--accent-primary)' }}
                          />
                        </div>

                        <div className="create-order-field-group" style={{ width: '180px' }}>
                          <label className="create-order-label">
                            <span className="create-order-label-text">Weight (MT)</span>
                          </label>
                          <input
                            type="number"
                            step="0.001"
                            min="0.001"
                            value={item.quantity !== undefined ? item.quantity : ''}
                            onChange={(e) => handleItemChange(index, 'quantity', e.target.value)}
                            placeholder="e.g. 2.944"
                            className="create-order-input"
                            style={{ fontWeight: '800' }}
                          />
                        </div>
                      </div>
                    )}

                    {/* LIVE SHEETS LEDGER AVAILABILITY FEEDBACK */}
                    {(() => {
                      const availInfo = (isSheet || isSlitCoil) ? checkSheetItemAvailability(item, liveSheetsLedger) : null;
                      if (!availInfo || (!item.thickness && !item.width)) return null;

                      return (
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                          fontSize: '0.78rem',
                          padding: '0.45rem 0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          backgroundColor: availInfo.isAvailable 
                            ? 'var(--status-success-bg)' 
                            : (availInfo.found ? 'var(--cta-bg)' : 'var(--status-danger-bg)'),
                          border: `1px solid ${availInfo.isAvailable ? 'var(--status-success-border)' : (availInfo.found ? 'var(--cta-border)' : 'var(--status-danger-border)')}`,
                          color: availInfo.isAvailable ? 'var(--status-success-text)' : (availInfo.found ? 'var(--cta-text)' : 'var(--status-danger-text)'),
                          fontWeight: '700'
                        }}>
                          {availInfo.isAvailable ? (
                            <span>✅ <strong>In Stock in Sheets Ledger:</strong> {availInfo.availablePcs} pcs ({availInfo.availableMT} MT available). Order will be Ready for Dispatch upon placement.</span>
                          ) : availInfo.found ? (
                            <span>⚠️ <strong>Partial Stock in Sheets Ledger:</strong> {availInfo.availablePcs} pcs ({availInfo.availableMT} MT available, shortage of {availInfo.shortageMT} MT). Order will be placed as <strong>Pending</strong> (needs production).</span>
                          ) : (
                            <span>ℹ️ <strong>Not Available in Sheets Ledger:</strong> Specification not in stock. Order will be placed as <strong>Pending</strong> and routed to Production Planning.</span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* PRICING & COST BREAKDOWN */}
                  <div className="pricing-breakdown-card">
                    <div className="pricing-breakdown-header">
                      <div className="pricing-breakdown-title">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ color: 'var(--accent-primary, #E58B2A)' }}>
                          <line x1="12" y1="1" x2="12" y2="23"></line>
                          <path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"></path>
                        </svg>
                        <span>Pricing &amp; Cost Breakdown</span>
                      </div>
                    </div>

                    <div className="pricing-breakdown-body">
                      {/* Input Section: 3 equal input fields */}
                      <div className="pricing-inputs-grid">
                        <div className="pricing-field">
                          <label className="pricing-field-label">
                            Basic Rate (₹/MT)
                          </label>
                          <input
                            type="number"
                            step="100"
                            value={item.basicRate !== undefined ? item.basicRate : ''}
                            onChange={(e) => handleItemChange(index, 'basicRate', e.target.value)}
                            placeholder="e.g. 58000"
                            className="pricing-field-input"
                          />
                        </div>

                        <div className="pricing-field">
                          <label className="pricing-field-label">
                            Loading Expenses (₹/MT)
                          </label>
                          <input
                            type="number"
                            step="50"
                            value={item.loadingExpense !== undefined ? item.loadingExpense : ''}
                            onChange={(e) => handleItemChange(index, 'loadingExpense', e.target.value)}
                            placeholder="0"
                            className="pricing-field-input"
                          />
                        </div>

                        <div className="pricing-field">
                          <label className="pricing-field-label">
                            Freight (₹/MT)
                          </label>
                          <input
                            type="number"
                            step="50"
                            value={item.freight !== undefined ? item.freight : ''}
                            onChange={(e) => handleItemChange(index, 'freight', e.target.value)}
                            placeholder="0"
                            className="pricing-field-input"
                          />
                        </div>
                      </div>

                      {/* Summary Section: Visually distinct summary area */}
                      <div className="pricing-summary-card">
                        <div className="pricing-summary-row">
                          <span className="pricing-summary-label">Net Delivered Rate</span>
                          <span className="pricing-summary-val-secondary">
                            {formatCurrency(details.netDeliveredRate)} <span className="pricing-summary-unit">/MT</span>
                          </span>
                        </div>
                        <div className="pricing-summary-divider" />
                        <div className="pricing-summary-row">
                          <span className="pricing-summary-label-primary">Total Amount</span>
                          <span className="pricing-summary-val-primary">{formatCurrency(details.lineTotal)}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ORDER REMARKS & SPECIAL NOTES */}
        <div className="create-order-field-group" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
          <label className="create-order-label">
            <span className="create-order-label-text" style={{ color: 'var(--accent-primary)', fontWeight: '700' }}>
              Order Remarks &amp; Quality Instructions (TC Status / Dispatch Notes)
            </span>
            <span className="create-order-label-helper">Optional Instructions</span>
          </label>
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="e.g. Provide Test Certificate, Dispatch via Trailer"
            className="create-order-input"
          />
        </div>

        {/* FINANCIAL SUMMARY BOX */}
        <div className="create-order-summary-box">
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
            <div>Basic Material Total: <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(totalBasicAmount)}</strong></div>
            <div>Loading Charges: {formatCurrency(totalLoadingAmount)} | Freight: {formatCurrency(totalFreightAmount)}</div>
            <div style={{ color: 'var(--accent-secondary)', fontWeight: '700', marginTop: '0.25rem' }}>
              Payment Due Date: {calculatedDueDate.slice(0, 10)} ({validCreditDays === 0 ? 'Immediate / Advance (0 Days)' : `${validCreditDays} Days Credit`})
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--text-secondary)' }}>GRAND TOTAL AMOUNT:</span>
            <div className="create-order-grand-total">
              {formatCurrency(grandTotal)}
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
};
