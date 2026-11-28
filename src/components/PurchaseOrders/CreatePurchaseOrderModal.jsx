import React, { useState, useMemo, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { RejectedBanner } from '../Approvals/RejectedBanner';
import { usePurchaseOrders, getMonthEndDate, getPOExpiryDate, isSpecialExtendedExpiryVendor } from '../../context/PurchaseOrderContext';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { STEEL_GRADES, STEEL_MATERIAL_TYPES } from '../Inventory/ReceiveStockModal';
import { formatCurrency, formatDate, inferMaterialTypeFromGrade, MAX_GST_LENGTH, sanitizeGstNumber } from '../../utils/formatters';
import { Plus, Trash2, FileCheck, Building, Calendar, MapPin, CreditCard, Sparkles, Clock } from 'lucide-react';

const PRESET_VENDORS = [
  {
    name: 'Steel Authority of India Limited',
    gstin: '20AAACS1234A1Z4',
    email: 'sales.corporate@sail.in',
    phone: '+91 11 2436 7481',
    address: 'Ispat Bhawan, Lodi Road, New Delhi - 110003'
  },
  {
    name: 'JSW Limited',
    gstin: '27AAACJ4321C1Z2',
    email: 'corporate.sales@jsw.in',
    phone: '+91 22 4286 1000',
    address: 'JSW Centre, Bandra Kurla Complex, Bandra (East), Mumbai - 400051'
  },
  {
    name: 'Steel Authority of India Limited (Bokaro Steel Plant)',
    gstin: '20AAACS1234A1Z4',
    email: 'sales.bokaro@sail.in',
    phone: '+91 6542 240 123',
    address: 'Bokaro Steel City Works, Bokaro, Jharkhand - 827001'
  },
  {
    name: 'Steel Authority of India Limited (Rourkela Plant)',
    gstin: '21AAACS1234A1Z5',
    email: 'sales.rourkela@sail.in',
    phone: '+91 661 251 0123',
    address: 'Rourkela Steel Plant Compound, Rourkela, Odisha - 769011'
  },
  {
    name: 'JSW Limited (Vijayanagar Plant)',
    gstin: '29AAACJ4321C1Z3',
    email: 'steel.sales@jsw.in',
    phone: '+91 839 528 2000',
    address: 'P.O. Vidyanagar, Toranagallu, Ballari, Karnataka - 583275'
  },
  {
    name: 'Tata Steel Ltd (Cold Rolling Mill Jamshedpur)',
    gstin: '20AAACT0012B1Z8',
    email: 'commercial.coils@tatasteel.com',
    phone: '+91 657 243 1111',
    address: 'Jamshedpur Works, Bistupur, Jamshedpur, Jharkhand - 831001'
  },
  {
    name: 'Jindal Steel & Power Ltd (Angul Works)',
    gstin: '21AAACJ9988D1Z9',
    email: 'angul.procurement@jindalsteel.com',
    phone: '+91 676 422 5000',
    address: 'Industrial Park, Chhendipada Road, Angul, Odisha - 759122'
  }
];

export const CreatePurchaseOrderModal = ({ isOpen, onClose, rejectedOrder = null }) => {
  const { createPurchaseOrder } = usePurchaseOrders();
  const { showToast, resubmitRejectedOrder } = useDb();
  const { currentUser, isAdmin, isManager } = useAuth();
  const isRejectedEditMode = Boolean(rejectedOrder);
  const [resubmitNotes, setResubmitNotes] = useState('');
  const [isResubmitting, setIsResubmitting] = useState(false);

  const [poNumberInput, setPoNumberInput] = useState(`KNS/PO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`);
  const [selectedVendorPreset, setSelectedVendorPreset] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [vendorGstin, setVendorGstin] = useState('');
  const [vendorEmail, setVendorEmail] = useState('');
  const [vendorPhone, setVendorPhone] = useState('');
  const [vendorAddress, setVendorAddress] = useState('');

  const [issueDate, setIssueDate] = useState(new Date().toISOString().slice(0, 10));
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 15);
    return d.toISOString().slice(0, 10);
  });

  // Dynamic expiry calculation:
  // Last day of next month for "Steel Authority of India Limited" and "JSW Limited";
  // Last day of current month for others.
  const isExtendedExpiry = useMemo(() => isSpecialExtendedExpiryVendor(vendorName), [vendorName]);
  const poExpiryDate = useMemo(() => getPOExpiryDate(issueDate, vendorName), [issueDate, vendorName]);

  const [deliveryLocation, setDeliveryLocation] = useState('Kashi Nath Steels Main Plant Yard, Bay B');
  const [paymentTerms, setPaymentTerms] = useState('30 Days Credit from LR Date');
  const [remarks, setRemarks] = useState('Material Test Certificate (MTC) as per IS standard mandatory with delivery.');

  const [items, setItems] = useState([
    {
      id: 'po-item-1',
      name: 'Hot Rolled Steel Coil (HR)',
      materialType: 'Hot Rolled (HR)',
      category: 'Coils',
      grade: 'IS 2062 E250BR',
      thickness: '3.0mm',
      width: '1250mm',
      length: 'Continuous (C)',
      quantityMT: '50',
      ratePerMT: ''
    }
  ]);

  useEffect(() => {
    if (!isOpen || !rejectedOrder) return;
    const d = rejectedOrder.orderData || {};
    setResubmitNotes('');
    setPoNumberInput(d.poNumber || rejectedOrder.referenceId || '');
    setVendorName(d.vendorName || '');
    setVendorGstin(sanitizeGstNumber(d.vendorGstin || ''));
    setVendorEmail(d.vendorEmail || '');
    setVendorPhone(d.vendorPhone || '');
    setVendorAddress(d.vendorAddress || '');
    if (d.issueDate) setIssueDate(String(d.issueDate).slice(0, 10));
    if (d.expectedDeliveryDate) setExpectedDeliveryDate(String(d.expectedDeliveryDate).slice(0, 10));
    if (d.deliveryLocation) setDeliveryLocation(d.deliveryLocation);
    if (d.paymentTerms) setPaymentTerms(d.paymentTerms);
    if (d.remarks !== undefined) setRemarks(d.remarks || '');
    if (Array.isArray(d.items) && d.items.length > 0) {
      setItems(d.items.map((it, idx) => ({
        ...it,
        id: it.id || `po-item-${idx}-${Date.now()}`,
        quantityMT: it.quantityMT !== undefined ? String(it.quantityMT) : '',
        ratePerMT: it.ratePerMT !== undefined ? String(it.ratePerMT) : '',
      })));
    }
  }, [isOpen, rejectedOrder]);

  const handleSelectVendorPreset = (vendorNameVal) => {
    setSelectedVendorPreset(vendorNameVal);
    const matched = PRESET_VENDORS.find(v => v.name === vendorNameVal);
    if (matched) {
      setVendorName(matched.name);
      setVendorGstin(sanitizeGstNumber(matched.gstin || ''));
      setVendorEmail(matched.email);
      setVendorPhone(matched.phone);
      setVendorAddress(matched.address);
    }
  };

  const handleAddItemRow = () => {
    setItems(prev => [
      ...prev,
      {
        id: `po-item-${Date.now()}`,
        name: 'Cold Rolled Steel Coil (CRCA)',
        materialType: 'Cold Rolled (CR)',
        category: 'Coils',
        grade: 'IS 513 CR 1',
        thickness: '1.2mm',
        width: '1000mm',
        length: 'Continuous (C)',
        quantityMT: '25',
        ratePerMT: ''
      }
    ]);
  };

  const handleRemoveItemRow = (id) => {
    if (items.length <= 1) return;
    setItems(prev => prev.filter(i => i.id !== id));
  };

  const handleItemChange = (id, field, value) => {
    setItems(prev => prev.map(item => {
      if (item.id === id) {
        const updated = { ...item, [field]: value };
        if (field === 'grade') {
          const inferredMat = inferMaterialTypeFromGrade(value, item.name);
          updated.materialType = inferredMat;
          updated.name = `${inferredMat} ${item.category === 'Sheets' ? 'Sheets' : 'Steel Coil'}`;
        } else if (field === 'category') {
          const mat = item.materialType || inferMaterialTypeFromGrade(item.grade, item.name);
          updated.name = `${mat} ${value === 'Sheets' ? 'Sheets' : 'Steel Coil'}`;
        }
        return updated;
      }
      return item;
    }));
  };

  // Calculations & Size-basis pendingMT tracking
  const calculatedItems = items.map(item => {
    const qty = parseFloat(item.quantityMT) || 0;
    const rate = parseFloat(item.ratePerMT) || 0;
    const rec = parseFloat(item.receivedMT) || 0;
    return {
      ...item,
      quantityMT: qty,
      ratePerMT: rate,
      amount: parseFloat((qty * rate).toFixed(2)),
      receivedMT: rec,
      pendingMT: Math.max(0, parseFloat((qty - rec).toFixed(3)))
    };
  });

  const subtotal = calculatedItems.reduce((sum, item) => sum + item.amount, 0);
  const totalMT = calculatedItems.reduce((sum, item) => sum + item.quantityMT, 0);
  const gstRatePercent = 18;
  const gstAmount = parseFloat((subtotal * (gstRatePercent / 100)).toFixed(2));
  const totalAmount = parseFloat((subtotal + gstAmount).toFixed(2));

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!vendorName.trim()) {
      showToast({ type: 'warning', title: 'Supplier Required', message: 'Please select or enter a Supplier / Vendor Name.' });
      return;
    }

    if (totalMT <= 0) {
      showToast({ type: 'warning', title: 'Quantity Required', message: 'Total ordered quantity must be greater than 0 MT.' });
      return;
    }

    const requiresAdminApproval = isManager && !isAdmin;

    const poData = {
      poNumber: poNumberInput.trim() || `KNS/PO/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`,
      vendorName: vendorName.trim(),
      vendorGstin: sanitizeGstNumber(vendorGstin),
      vendorEmail: vendorEmail.trim(),
      vendorPhone: vendorPhone.trim(),
      vendorAddress: vendorAddress.trim(),
      issueDate: new Date(issueDate).toISOString(),
      expiryDate: poExpiryDate,
      expectedDeliveryDate: new Date(expectedDeliveryDate).toISOString(),
      deliveryLocation,
      paymentTerms,
      status: requiresAdminApproval ? 'Pending Approval' : 'Issued',
      approvalStatus: requiresAdminApproval ? 'Pending Approval' : 'Approved',
      createdBy: currentUser ? {
        id: currentUser.id,
        name: currentUser.name,
        role: currentUser.role
      } : null,
      items: calculatedItems,
      subtotal,
      gstRatePercent,
      gstAmount,
      totalAmount,
      remarks
    };

    if (isRejectedEditMode && rejectedOrder) {
      setIsResubmitting(true);
      try {
        const res = await resubmitRejectedOrder(rejectedOrder.rejectedId, {
            ...(rejectedOrder.orderData || {}),
            ...poData,
            poNumber: rejectedOrder.referenceId || poData.poNumber,
            id: rejectedOrder.referenceId || poData.poNumber,
            status: 'Pending Approval',
            approvalStatus: 'Pending Approval',
          }, { notes: resubmitNotes.trim() });
        if (res && res.success) {
          onClose();
        }
      } finally {
        setIsResubmitting(false);
      }
      return;
    }

    createPurchaseOrder(poData);
    if (requiresAdminApproval) {
      showToast({
        type: 'info',
        title: 'Submitted for Admin Approval',
        message: `Purchase Order ${poData.poNumber} submitted! It will be added to the Purchase Orders module once approved by Admin.`
      });
    } else {
      showToast({
        type: 'success',
        title: 'Purchase Order Issued',
        message: `Purchase Order ${poData.poNumber} has been officially issued and added to Purchase Orders.`
      });
    }
    onClose();
  };

  return (
    <Modal 
      isOpen={isOpen} 
      onClose={onClose} 
      title={isRejectedEditMode ? `Edit & Resubmit Rejected Purchase Order (${rejectedOrder.referenceId})` : isManager && !isAdmin ? "📝 Prepare Purchase Order (Requires Admin Approval)" : "📜 Issue New Supplier Purchase Order (PO)"} 
      maxWidth="920px"
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {isRejectedEditMode && (
          <RejectedBanner
            rejectedOrder={rejectedOrder}
            resubmitNotes={resubmitNotes}
            onChangeNotes={setResubmitNotes}
          />
        )}
        
        {/* PO Reference & Vendor Selection Header */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-primary)' }}>
              Purchase Order No. (PO Ref) *
            </label>
            <input
              type="text"
              value={poNumberInput}
              onChange={(e) => setPoNumberInput(e.target.value)}
              className="input-field"
              style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-primary)' }}
              readOnly={isRejectedEditMode}
              required
            />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-secondary)' }}>
              Quick Select Steel Mill / Vendor Preset
            </label>
            <select
              value={selectedVendorPreset}
              onChange={(e) => handleSelectVendorPreset(e.target.value)}
              className="input-field"
              style={{ cursor: 'pointer' }}
            >
              <option value="">-- Choose Vendor or Type Custom --</option>
              {PRESET_VENDORS.map(v => (
                <option key={v.name} value={v.name}>{v.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Vendor Details Card */}
        <div style={{
          padding: '1rem',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--bg-subtle-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem'
        }}>
          <h4 style={{ fontSize: '0.88rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem', margin: 0 }}>
            <Building size={16} color="var(--accent-primary)" /> Supplier / Vendor Details
          </h4>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label">Vendor Name *</label>
              <input
                type="text"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. SAIL Bokaro / Rourkela Steel Plant"
                className="input-field"
                required
              />
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Vendor GSTIN</span>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>({vendorGstin.length}/{MAX_GST_LENGTH})</span>
              </label>
              <input
                type="text"
                maxLength={MAX_GST_LENGTH}
                value={vendorGstin}
                onChange={(e) => setVendorGstin(sanitizeGstNumber(e.target.value))}
                placeholder="15-char GSTIN (e.g. 21AAACS1234A1Z5)"
                className="input-field"
                style={{ fontFamily: 'monospace', textTransform: 'uppercase' }}
              />
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label">Email Address</label>
              <input
                type="email"
                value={vendorEmail}
                onChange={(e) => setVendorEmail(e.target.value)}
                placeholder="sales@mill.com"
                className="input-field"
              />
            </div>

            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label">Contact Phone</label>
              <input
                type="text"
                value={vendorPhone}
                onChange={(e) => setVendorPhone(e.target.value)}
                placeholder="+91 98000 00000"
                className="input-field"
              />
            </div>
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Vendor Address</label>
            <input
              type="text"
              value={vendorAddress}
              onChange={(e) => setVendorAddress(e.target.value)}
              placeholder="Full factory or sales office address"
              className="input-field"
            />
          </div>
        </div>

        {/* Dates, Month-End Expiry & Payment Terms Row */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Issue Date *</label>
            <input
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              className="input-field"
              required
            />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ color: isExtendedExpiry ? 'var(--status-success-text)' : 'var(--cta-text)', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <Clock size={13} color={isExtendedExpiry ? 'var(--status-success-text)' : 'var(--cta-text)'} /> 
              {isExtendedExpiry ? 'Next Month-End Expiry' : 'Month-End Expiry Date'}
            </label>
            <input
              type="text"
              value={formatDate(poExpiryDate)}
              className="input-field"
              style={{ 
                fontWeight: '800', 
                color: isExtendedExpiry ? 'var(--status-success-text)' : 'var(--cta-text)', 
                backgroundColor: isExtendedExpiry ? 'var(--status-success-bg)' : 'var(--cta-bg)',
                borderColor: isExtendedExpiry ? 'var(--status-success-border)' : 'var(--cta-border)'
              }}
              readOnly
            />
            {isExtendedExpiry && (
              <span style={{ fontSize: '0.68rem', color: 'var(--status-success-text)', fontWeight: '700', marginTop: '0.2rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <Sparkles size={11} /> Next month-end validity applied for {vendorName.toUpperCase().includes('JSW') ? 'JSW Limited' : 'Steel Authority of India Limited'}
              </span>
            )}
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Expected Delivery Date *</label>
            <input
              type="date"
              value={expectedDeliveryDate}
              onChange={(e) => setExpectedDeliveryDate(e.target.value)}
              className="input-field"
              required
            />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Payment Terms</label>
            <select
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
              className="input-field"
            >
              <option value="30 Days Credit from LR Date">30 Days Credit from LR Date</option>
              <option value="45 Days Credit">45 Days Credit</option>
              <option value="100% Advance Payment">100% Advance Payment</option>
              <option value="50% Advance / 50% on Delivery">50% Advance / 50% Delivery</option>
              <option value="Letter of Credit (LC at Sight)">Letter of Credit (LC at Sight)</option>
            </select>
          </div>
        </div>

        {/* Order Line Items Section */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h4 style={{ fontSize: '0.92rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              Size-Wise Material Specifications ({items.length} {items.length === 1 ? 'Size' : 'Sizes'})
            </h4>
            <button
              type="button"
              onClick={handleAddItemRow}
              className="btn btn-secondary"
              style={{ padding: '0.3rem 0.75rem', fontSize: '0.78rem', gap: '0.35rem', fontWeight: '700' }}
            >
              <Plus size={15} /> Add Size Spec
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {items.map((item, idx) => {
              const qty = parseFloat(item.quantityMT) || 0;
              const rate = parseFloat(item.ratePerMT) || 0;
              const lineTotal = qty * rate;

              return (
                <div key={item.id} className="po-size-spec-card">
                  {/* Card Header */}
                  <div className="po-size-spec-header">
                    <div className="po-size-spec-title">
                      <span className="badge badge-info" style={{ fontSize: '0.72rem', padding: '0.2rem 0.55rem' }}>
                        Size Row #{idx + 1}
                      </span>
                      <span style={{ color: 'var(--text-primary)', fontWeight: '800' }}>
                        {item.thickness ? item.thickness : 'Thk'} × {item.width ? item.width : 'Width'}
                      </span>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', fontWeight: '600' }}>
                        ({item.materialType || inferMaterialTypeFromGrade(item.grade)} • {item.grade})
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        Line Basic Value:{' '}
                        <strong style={{ color: lineTotal > 0 ? 'var(--status-success-text)' : 'var(--text-muted)', fontSize: '0.88rem', fontFamily: 'monospace' }}>
                          {lineTotal > 0 ? `₹${lineTotal.toLocaleString('en-IN')}` : 'N/A'}
                        </strong>
                      </span>

                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItemRow(item.id)}
                          className="btn btn-danger"
                          style={{ padding: '0.25rem 0.55rem', fontSize: '0.72rem', gap: '0.25rem', height: '28px' }}
                          title="Remove Size Specification"
                        >
                          <Trash2 size={13} />
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Form Row 1: Material Category, Quality / Type, Grade */}
                  <div className="po-size-spec-grid-row1">
                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ height: '1.4rem', display: 'flex', alignItems: 'center', margin: 0 }}>
                        Material Category
                      </label>
                      <select
                        value={item.category}
                        onChange={(e) => handleItemChange(item.id, 'category', e.target.value)}
                        className="select-field"
                        style={{ height: '38px', fontSize: '0.85rem' }}
                      >
                        <option value="Coils">Master Coils</option>
                        <option value="Sheets">Cut Steel Sheets</option>
                        <option value="Slit Coils">Slit Coils</option>
                      </select>
                    </div>

                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ height: '1.4rem', display: 'flex', alignItems: 'center', color: 'var(--accent-primary)', fontWeight: '800', margin: 0 }}>
                        Steel Quality / Type *
                      </label>
                      <select
                        value={item.materialType || inferMaterialTypeFromGrade(item.grade, item.name)}
                        onChange={(e) => {
                          const mat = e.target.value;
                          let newGrade = item.grade;
                          if (mat.includes('CR')) {
                            if (!item.grade.includes('CR') && item.grade !== 'CRFH') newGrade = 'IS 513 CR 1';
                          } else if (mat.includes('GP')) {
                            if (!item.grade.includes('GSM')) newGrade = '120 GSM';
                          } else if (mat.includes('GL')) {
                            if (!item.grade.includes('AZ')) newGrade = 'AZ-150';
                          } else if (mat.includes('HRPO')) {
                            newGrade = 'HRPO';
                          } else if (mat.includes('HR')) {
                            if (!item.grade.includes('2062') && !item.grade.includes('10578')) newGrade = 'IS 2062 E250BR';
                          }
                          setItems(prev => prev.map(it => it.id === item.id ? {
                            ...it,
                            materialType: mat,
                            grade: newGrade,
                            name: `${mat} ${it.category === 'Sheets' ? 'Sheets' : 'Steel Coil'}`
                          } : it));
                        }}
                        className="select-field"
                        style={{ height: '38px', fontSize: '0.85rem', fontWeight: '700', color: 'var(--accent-text)', borderColor: 'var(--accent-border)' }}
                      >
                        {STEEL_MATERIAL_TYPES.map(m => (
                          <option key={m} value={m}>{m}</option>
                        ))}
                      </select>
                    </div>

                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ height: '1.4rem', display: 'flex', alignItems: 'center', margin: 0 }}>
                        Steel Grade *
                      </label>
                      <select
                        value={item.grade}
                        onChange={(e) => handleItemChange(item.id, 'grade', e.target.value)}
                        className="select-field"
                        style={{ height: '38px', fontSize: '0.85rem' }}
                      >
                        {STEEL_GRADES.map(g => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Form Row 2: Thickness, Width, Order Qty (MT), Rate per MT */}
                  <div className="po-size-spec-grid-row2">
                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ height: '1.4rem', display: 'flex', alignItems: 'center', margin: 0 }}>
                        Thickness *
                      </label>
                      <input
                        type="text"
                        value={item.thickness}
                        onChange={(e) => handleItemChange(item.id, 'thickness', e.target.value)}
                        placeholder="e.g. 3.0mm"
                        className="input-field"
                        style={{ height: '38px', fontSize: '0.85rem' }}
                        required
                      />
                    </div>

                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ height: '1.4rem', display: 'flex', alignItems: 'center', margin: 0 }}>
                        Width *
                      </label>
                      <input
                        type="text"
                        value={item.width}
                        onChange={(e) => handleItemChange(item.id, 'width', e.target.value)}
                        placeholder="e.g. 1250mm"
                        className="input-field"
                        style={{ height: '38px', fontSize: '0.85rem' }}
                        required
                      />
                    </div>

                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ height: '1.4rem', display: 'flex', alignItems: 'center', color: 'var(--accent-primary)', fontWeight: '800', margin: 0 }}>
                        Order Qty (MT) *
                      </label>
                      <input
                        type="number"
                        step="0.001"
                        min="0.001"
                        value={item.quantityMT}
                        onChange={(e) => handleItemChange(item.id, 'quantityMT', e.target.value)}
                        placeholder="Qty in MT"
                        className="input-field"
                        style={{ height: '38px', fontSize: '0.85rem', fontWeight: '800', color: 'var(--accent-primary)' }}
                        required
                      />
                    </div>

                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ height: '1.4rem', display: 'flex', alignItems: 'center', color: 'var(--status-success-text)', fontWeight: '800', margin: 0 }}>
                        Rate / MT (₹) <span style={{ fontSize: '0.68rem', fontWeight: 'normal', color: 'var(--text-muted)', marginLeft: '0.25rem' }}>(Optional)</span>
                      </label>
                      <input
                        type="number"
                        step="100"
                        value={item.ratePerMT}
                        onChange={(e) => handleItemChange(item.id, 'ratePerMT', e.target.value)}
                        placeholder="e.g. 48500"
                        className="input-field"
                        style={{ height: '38px', fontSize: '0.85rem', fontWeight: '800', color: 'var(--status-success-text)' }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>


        {/* Remarks & Financial Summary Box */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          gap: '1rem',
          padding: '1rem',
          backgroundColor: 'var(--status-success-bg)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--status-success-border)'
        }}>
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontSize: '0.75rem' }}>Terms & Special Instructions</label>
            <textarea
              rows="3"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              className="input-field"
              style={{ fontSize: '0.75rem' }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', justifyContent: 'center', fontSize: '0.82rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Total Volume Ordered:</span>
              <strong style={{ color: 'var(--accent-text)', fontSize: '0.95rem' }}>{totalMT.toFixed(3)} MT</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Basic Subtotal Value:</span>
              <strong style={{ color: 'var(--text-primary)' }}>{subtotal > 0 ? `₹${subtotal.toLocaleString('en-IN')}` : 'N/A'}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Integrated GST (18%):</span>
              <strong style={{ color: 'var(--text-secondary)' }}>{gstAmount > 0 ? `₹${gstAmount.toLocaleString('en-IN')}` : 'N/A'}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.3rem', borderTop: '1px solid var(--status-success-border)' }}>
              <span style={{ color: 'var(--status-success-text)', fontWeight: '800' }}>Gross PO Total Value:</span>
              <strong style={{ color: 'var(--status-success-text)', fontSize: '1.1rem', fontWeight: '900' }}>{totalAmount > 0 ? `₹${totalAmount.toLocaleString('en-IN')}` : 'N/A'}</strong>
            </div>
          </div>
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
          <button type="button" onClick={onClose} className="btn btn-outline" disabled={isResubmitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn-cta" disabled={isResubmitting} style={{ padding: '0.6rem 1.2rem', gap: '0.4rem' }}>
            <Sparkles size={16} />
            <span>
              {isRejectedEditMode
                ? (isResubmitting ? 'Resubmitting...' : 'Resubmit for Approval')
                : (isManager && !isAdmin ? 'Submit for Admin Approval' : 'Issue Purchase Order')}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
