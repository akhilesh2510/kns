import React, { useState, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { useInventory } from '../../context/InventoryContext';
import { useAuth } from '../../context/AuthContext';
import { usePurchaseOrders } from '../../context/PurchaseOrderContext';
import { useDb } from '../../context/DbContext';
import { formatCurrency, inferMaterialTypeFromGrade } from '../../utils/formatters';
import { Truck, Layers, Box, CheckCircle2, MapPin, Scale, FileCheck, ShieldAlert, AlertCircle } from 'lucide-react';
import { RejectedBanner } from '../Approvals/RejectedBanner';
import './InventoryResponsive.css';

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

export const STORAGE_LOCATIONS = [
  'D-34/1',
  '307 Loha Mandi',
  'Others'
];

export const ReceiveStockModal = ({ isOpen, onClose, rejectedOrder = null }) => {
  const { addProduct, submitInwardForApproval } = useInventory();
  const { purchaseOrders, receivePOItemStock, getEffectivePOStatus } = usePurchaseOrders();
  const { currentUser, isAdmin } = useAuth();
  const { showToast, resubmitRejectedOrder } = useDb();
  const isRejectedEditMode = Boolean(rejectedOrder);
  const [resubmitNotes, setResubmitNotes] = useState('');
  const [isResubmitting, setIsResubmitting] = useState(false);

  const activePOs = (purchaseOrders || []).filter(p => {
    if (p.status === 'Pending Approval' || p.approvalStatus === 'Pending Approval') return false;
    const eff = getEffectivePOStatus ? getEffectivePOStatus(p) : p.status;
    return eff === 'Issued' || eff === 'Partially Received';
  });

  // Inward Mode: 'PO_REQUIRED' (Only Against Issued PO) vs 'DIRECT_ENTRY' (Direct Unlinked Entry)
  const [inwardMode, setInwardMode] = useState('PO_REQUIRED');
  const [selectedPoId, setSelectedPoId] = useState(activePOs[0]?.id || '');
  const [selectedPoItemIndex, setSelectedPoItemIndex] = useState(0);

  const [formFactor, setFormFactor] = useState('Coil'); // 'Coil' or 'Sheet'
  const [materialType, setMaterialType] = useState('Hot Rolled (HR)');
  const [grade, setGrade] = useState('IS 2062 E250BR');
  
  // Coil No Input (Empty by default)
  const [coilNumberInput, setCoilNumberInput] = useState('');
  
  // Dimensions (Empty by default)
  const [thickness, setThickness] = useState(''); // mm
  const [width, setWidth] = useState(''); // mm
  const [length, setLength] = useState(''); // mm (for Sheet)
  
  // Weights (Billed Wt Mandatory, Actual Wt Optional)
  const [billedWeight, setBilledWeight] = useState(''); // CH.WT. (MT) - Mandatory
  const [actualWeight, setActualWeight] = useState(''); // Weighbridge Actual Wt (MT) - Optional
  
  // Financial & Remarks
  const [basicRate, setBasicRate] = useState(''); // ₹/MT
  const [remarks, setRemarks] = useState('');
  
  // Location
  const [storageArea, setStorageArea] = useState('D-34/1');
  const [customStorageArea, setCustomStorageArea] = useState('');
  const [supplierName, setSupplierName] = useState('');

  useEffect(() => {
    if (!isOpen || !rejectedOrder) return;
    const d = rejectedOrder.orderData || {};
    setResubmitNotes('');
    if (d.mode === 'PO_LINKED' || d.poId) {
      setInwardMode('PO_REQUIRED');
      if (d.poId) setSelectedPoId(d.poId);
      if (d.itemIndex !== undefined) setSelectedPoItemIndex(d.itemIndex);
      const inw = d.inwardDetails || {};
      setFormFactor(inw.category === 'Sheets' ? 'Sheet' : 'Coil');
      if (inw.materialType) setMaterialType(inw.materialType);
      if (inw.grade) setGrade(inw.grade);
      setCoilNumberInput(inw.coilNo || d.coilNo || '');
      setThickness(String(inw.thickness || '').replace(/mm/i, ''));
      setWidth(String(inw.width || '').replace(/mm/i, ''));
      setLength(String(inw.length || '').replace(/mm|Continuous\s*\(C\)/gi, ''));
      setBilledWeight(inw.receivedMT !== undefined ? String(inw.receivedMT) : String(d.summaryWeightMT || ''));
      setActualWeight(inw.actualWeight !== undefined && inw.actualWeight !== null ? String(inw.actualWeight) : '');
      setRemarks(inw.remarks || '');
      setSupplierName(d.vendorName || '');
      const loc = inw.location || d.location || 'D-34/1';
      if (STORAGE_LOCATIONS.includes(loc)) {
        setStorageArea(loc);
      } else {
        setStorageArea('Others');
        setCustomStorageArea(loc);
      }
    } else {
      setInwardMode('DIRECT_ENTRY');
      const pd = d.productData || d;
      setFormFactor(pd.formFactor || (pd.category === 'Sheets' ? 'Sheet' : 'Coil'));
      if (pd.materialType) setMaterialType(pd.materialType);
      if (pd.grade) setGrade(pd.grade);
      setCoilNumberInput(pd.coilNo || d.coilNo || '');
      setThickness(pd.thickness !== undefined ? String(pd.thickness) : '');
      setWidth(pd.width !== undefined ? String(pd.width) : '');
      setLength(pd.length !== undefined && pd.length !== null ? String(pd.length) : '');
      setBilledWeight(pd.billedWeight !== undefined ? String(pd.billedWeight) : String(pd.quantity || d.summaryWeightMT || ''));
      setActualWeight(pd.actualWeight !== undefined && pd.actualWeight !== null ? String(pd.actualWeight) : '');
      setBasicRate(pd.unitPrice !== undefined ? String(pd.unitPrice) : '');
      setRemarks(pd.remarks || '');
      setSupplierName(pd.supplier || d.supplierName || '');
      const loc = pd.location || d.location || 'D-34/1';
      if (STORAGE_LOCATIONS.includes(loc)) {
        setStorageArea(loc);
      } else {
        setStorageArea('Others');
        setCustomStorageArea(loc);
      }
    }
  }, [isOpen, rejectedOrder]);

  const currentPo = activePOs.find(p => p.id === selectedPoId) || activePOs[0] || null;
  const currentPoItem = currentPo && currentPo.items ? (currentPo.items[selectedPoItemIndex] || currentPo.items[0]) : null;

  // Auto-fill supplier name, specifications, dimensions, form factor, grade, rate, and pending quantity from PO item
  const handlePoSelectionChange = (poId, itemIdx = 0) => {
    setSelectedPoId(poId);
    setSelectedPoItemIndex(itemIdx);
    const po = activePOs.find(p => p.id === poId);
    if (po) {
      setSupplierName(po.vendorName);
      const item = (po.items && po.items[itemIdx]) || (po.items && po.items[0]) || null;
      if (item) {
        // Auto-select form factor (Sheet vs Coil)
        const isSheet = item.category === 'Sheets' || (item.name && item.name.toLowerCase().includes('sheet')) || (item.length && !item.length.toLowerCase().includes('cont') && !item.length.toLowerCase().includes('coil'));
        const newFormFactor = isSheet ? 'Sheet' : 'Coil';
        setFormFactor(newFormFactor);

        // Grade: Pick up steel grade directly from PO item!
        if (item.grade) {
          setGrade(item.grade);
        }

        // Steel Quality: Pick up steel quality directly from PO item or infer accurately from grade
        if (item.materialType) {
          setMaterialType(item.materialType);
        } else {
          setMaterialType(inferMaterialTypeFromGrade(item.grade, item.name));
        }

        // Dimensions
        const thkVal = (item.thickness || '').replace(/[^\d.]/g, '');
        if (thkVal) setThickness(thkVal);

        const widthVal = (item.width || '').replace(/[^\d.]/g, '');
        if (widthVal) setWidth(widthVal);

        if (isSheet) {
          const lenVal = (item.length || '').replace(/[^\d.]/g, '');
          setLength(lenVal || '2500');
        }

        // Basic Rate
        if (item.ratePerMT) setBasicRate(item.ratePerMT.toString());

        // Billed weight: pre-fill with pending MT
        const ordQty = parseFloat(item.quantityMT) || 0;
        const recQty = parseFloat(item.receivedMT) || 0;
        const remQty = Math.max(0, parseFloat((ordQty - recQty).toFixed(3)));
        if (remQty > 0) {
          setBilledWeight(remQty.toString());
        } else if (ordQty > 0) {
          setBilledWeight(ordQty.toString());
        }
      }
    }
  };

  // Synchronize PO and line item specifications (Steel Quality & Grade) when opening modal or changing active POs
  useEffect(() => {
    if (isOpen && inwardMode === 'PO_REQUIRED' && activePOs.length > 0) {
      const poToUse = activePOs.find(p => p.id === selectedPoId) || activePOs[0];
      if (poToUse) {
        const itemIdx = (selectedPoItemIndex < (poToUse.items?.length || 0)) ? selectedPoItemIndex : 0;
        handlePoSelectionChange(poToUse.id, itemIdx);
      }
    }
  }, [isOpen, inwardMode, activePOs]);

  const handleFormFactorChange = (type) => {
    setFormFactor(type);
    if (type === 'Sheet') {
      setGrade('IS 513 CR 1');
      setMaterialType('Cold Rolled (CR)');
    } else {
      setGrade('IS 2062 E250BR');
      setMaterialType('Hot Rolled (HR)');
    }
  };

  const parsedBilled = parseFloat(billedWeight) || 0;
  const parsedActual = actualWeight !== '' && actualWeight !== null ? parseFloat(actualWeight) : null;
  // Weight difference: Actual Scale Weight minus Billed Invoice Weight
  // If actual > billed, diff is positive (+MT, gain/excess)
  // If actual < billed, diff is negative (-MT, shortage/deducted weight)
  const weightDiff = parsedActual !== null ? parseFloat((parsedActual - parsedBilled).toFixed(3)) : null;
  const deductedWeight = weightDiff !== null && weightDiff < 0 ? Math.abs(weightDiff) : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (parsedBilled <= 0) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Billed Weight (CH.WT.) must be greater than 0 MT.'
      });
      return;
    }
    if (formFactor === 'Coil' && !coilNumberInput.trim()) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please enter Coil Number.'
      });
      return;
    }

    const finalStorageLocation = storageArea === 'Others' 
      ? (customStorageArea.trim() || 'Custom Stockyard Site') 
      : storageArea;

    const fullCoilNo = formFactor === 'Coil' ? coilNumberInput.trim() : '';

    // STRICT INWARD AGAINST PURCHASE ORDER VALIDATION
    if (inwardMode === 'PO_REQUIRED') {
      if (!selectedPoId || !currentPo) {
        showToast({
          type: 'error',
          title: 'Inward Blocked',
          message: 'Inward stock can ONLY be added against an active issued Purchase Order!'
        });
        return;
      }

      const inwardDetails = {
        receivedMT: parsedBilled,
        actualWeight: parsedActual,
        deductedWeight: deductedWeight > 0 ? deductedWeight : null,
        weightDifference: weightDiff,
        coilNo: fullCoilNo,
        heatNumber: `HT-${Math.floor(10000 + Math.random() * 90000)}`,
        supplierInvoice: currentPo.poNumber,
        location: finalStorageLocation,
        materialType: materialType,
        grade: grade,
        thickness: `${thickness}mm`,
        width: `${width}mm`,
        length: formFactor === 'Sheet' ? `${length}mm` : 'Continuous (C)',
        category: formFactor === 'Sheet' ? 'Sheets' : 'Coils',
        remarks: remarks.trim()
      };

      if (isRejectedEditMode && rejectedOrder) {
        setIsResubmitting(true);
        try {
          const res = await resubmitRejectedOrder(rejectedOrder.rejectedId, {
              ...(rejectedOrder.orderData || {}),
              mode: 'PO_LINKED',
              poId: selectedPoId,
              poNumber: currentPo.poNumber,
              vendorName: currentPo.vendorName,
              itemIndex: selectedPoItemIndex,
              itemLabel: currentPoItem ? `${currentPoItem.thickness} × ${currentPoItem.width} (${currentPoItem.grade})` : 'PO Item',
              inwardDetails,
              summaryWeightMT: inwardDetails.receivedMT,
              coilNo: inwardDetails.coilNo,
              location: inwardDetails.location,
            }, { notes: resubmitNotes.trim() });
          if (res && res.success) onClose();
        } finally {
          setIsResubmitting(false);
        }
        return;
      }

      if (!isAdmin) {
        submitInwardForApproval({
          mode: 'PO_LINKED',
          poId: selectedPoId,
          poNumber: currentPo.poNumber,
          vendorName: currentPo.vendorName,
          itemIndex: selectedPoItemIndex,
          itemLabel: currentPoItem ? `${currentPoItem.thickness} × ${currentPoItem.width} (${currentPoItem.grade})` : 'PO Item',
          inwardDetails,
          summaryWeightMT: inwardDetails.receivedMT,
          coilNo: inwardDetails.coilNo,
          location: inwardDetails.location,
          submittedBy: currentUser ? { id: currentUser.id, name: currentUser.name, role: currentUser.role } : null
        });
        showToast({
          type: 'info',
          title: 'Inward Submitted for Admin Approval',
          message: `PO inward (${inwardDetails.receivedMT.toFixed(3)} MT against ${currentPo.poNumber}) sent to Admin for approval.`
        });
        onClose();
        return;
      }

      const res = receivePOItemStock(selectedPoId, selectedPoItemIndex, inwardDetails);
      if (res.success) {
        onClose();
      } else {
        showToast({
          type: 'error',
          title: 'Inward Error',
          message: res.message
        });
      }
      return;
    }

    // Direct Entry (Unlinked Emergency Inward)
    const formattedSize = formFactor === 'Sheet'
      ? `${thickness}mm x ${width}mm x ${length}mm`
      : `${thickness}mm x ${width}mm x Continuous (C)`;

    const categoryName = formFactor === 'Sheet' ? 'Sheets' : 'Coils';
    const itemName = `${materialType} ${formFactor} (${grade})`;

    const directProductData = {
      sku: `${formFactor === 'Sheet' ? 'SHT' : 'COIL'}-${grade.replace(/\s+/g, '')}-${thickness}MM`,
      name: itemName,
      category: categoryName,
      formFactor,
      materialType,
      thickness: parseFloat(thickness) || 3.0,
      width: parseFloat(width) || 1250,
      length: formFactor === 'Sheet' ? (parseFloat(length) || 2500) : null,
      coilNo: fullCoilNo,
      size: formattedSize,
      grade,
      weight: `${parsedBilled} MT`,
      billedWeight: parsedBilled,
      actualWeight: parsedActual,
      deductedWeight: deductedWeight > 0 ? deductedWeight : null,
      weightDifference: weightDiff,
      remarks: remarks.trim(),
      date: new Date().toISOString().slice(0, 10),
      description: `Inward shipment at ${finalStorageLocation}. Billed: ${parsedBilled}MT, Actual: ${parsedActual ? `${parsedActual}MT` : 'N/A'}.${weightDiff !== null && weightDiff !== 0 ? ` (Diff: ${weightDiff > 0 ? `+${weightDiff.toFixed(3)}` : weightDiff.toFixed(3)} MT).` : ''}${remarks.trim() ? ` Remarks: ${remarks.trim()}.` : ''} Supplier: ${supplierName || 'Mill Direct'}`,
      quantity: parsedBilled,
      minThreshold: 5,
      unitPrice: parseFloat(basicRate) || 58500.00,
      costPrice: (parseFloat(basicRate) || 58500.00) * 0.85,
      supplier: supplierName || 'Mill Direct Inward',
      location: finalStorageLocation
    };

    if (isRejectedEditMode && rejectedOrder) {
      setIsResubmitting(true);
      try {
        const res = await resubmitRejectedOrder(rejectedOrder.rejectedId, {
            ...(rejectedOrder.orderData || {}),
            mode: 'DIRECT_ENTRY',
            productData: directProductData,
            supplierName: directProductData.supplier,
            summaryWeightMT: parsedBilled,
            coilNo: fullCoilNo,
            location: finalStorageLocation,
            itemLabel: `${itemName} (${formattedSize})`,
          }, { notes: resubmitNotes.trim() });
        if (res && res.success) onClose();
      } finally {
        setIsResubmitting(false);
      }
      return;
    }

    if (!isAdmin) {
      submitInwardForApproval({
        mode: 'DIRECT_ENTRY',
        productData: directProductData,
        supplierName: directProductData.supplier,
        summaryWeightMT: parsedBilled,
        coilNo: fullCoilNo,
        location: finalStorageLocation,
        itemLabel: `${itemName} (${formattedSize})`,
        submittedBy: currentUser ? { id: currentUser.id, name: currentUser.name, role: currentUser.role } : null
      });
      showToast({
        type: 'info',
        title: 'Inward Submitted for Admin Approval',
        message: `Direct inward entry (${parsedBilled.toFixed(3)} MT — ${fullCoilNo}) sent to Admin for approval.`
      });
      onClose();
      return;
    }

    addProduct(directProductData);
    onClose();
  };

  const activeStorageDisplay = storageArea === 'Others' ? (customStorageArea || 'Custom Address') : storageArea;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isRejectedEditMode ? `Edit & Resubmit Rejected Inward (${rejectedOrder.referenceId})` : "Receive Inward Factory Stock Shipment"}
      maxWidth="780px"
      footer={
        <>
          <button type="button" onClick={onClose} className="btn btn-secondary" disabled={isResubmitting}>
            Cancel
          </button>
          <button type="button" onClick={handleSubmit} disabled={isResubmitting} className={`btn ${isRejectedEditMode ? 'btn-primary' : isAdmin ? 'btn-success' : 'btn-warning'}`}>
            <Truck size={16} />
            <span>
              {isRejectedEditMode
                ? (isResubmitting ? 'Resubmitting...' : 'Resubmit for Approval')
                : (isAdmin ? 'Confirm Inward Stock Entry' : 'Submit Inward for Admin Approval')}
            </span>
          </button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="inv-modal-form">
        {isRejectedEditMode && (
          <RejectedBanner
            rejectedOrder={rejectedOrder}
            resubmitNotes={resubmitNotes}
            onChangeNotes={setResubmitNotes}
          />
        )}
        {!isAdmin && (
          <div className="inv-alert-box" style={{
            backgroundColor: 'var(--cta-bg)',
            border: '1px solid var(--cta-border)',
            color: 'var(--cta-text)',
            fontSize: '0.82rem',
            borderRadius: 'var(--radius-md)'
          }}>
            <span>
              ⏳ Admin Approval Required: Inward shipments submitted by Purchase are held in the Pending Approval Queue until approved by an Administrator.
            </span>
          </div>
        )}
        
        {/* INWARD POLICY SELECTION: AGAINST PURCHASE ORDER VS DIRECT ENTRY */}
        <div
          className="inv-policy-card"
          style={{
            backgroundColor: inwardMode === 'PO_REQUIRED' ? 'var(--bg-subtle)' : 'var(--cta-bg)',
            border: `1.5px solid ${inwardMode === 'PO_REQUIRED' ? 'var(--bg-subtle-border)' : 'var(--cta-border)'}`,
          }}
        >
          <div className="inv-policy-header">
            <label className="inv-policy-title">
              <FileCheck size={18} color="var(--accent-primary)" />
              <span>Inward Policy &amp; Purchase Order Mandatory Control</span>
            </label>
            
            <span className={`badge inv-policy-badge ${inwardMode === 'PO_REQUIRED' ? 'badge-primary' : 'badge-warning'}`}>
              {inwardMode === 'PO_REQUIRED' ? '🔒 PO Required & Linked' : '⚡ Unlinked Direct Inward'}
            </span>
          </div>

          {/* Mode Selector Buttons */}
          <div className="inv-mode-toggle-grid">
            <button
              type="button"
              onClick={() => setInwardMode('PO_REQUIRED')}
              className={`btn inv-mode-btn ${inwardMode === 'PO_REQUIRED' ? 'btn-primary' : 'btn-outline'}`}
            >
              <FileCheck size={16} />
              <span>Against Issued Purchase Order (Required)</span>
            </button>

            <button
              type="button"
              onClick={() => setInwardMode('DIRECT_ENTRY')}
              className={`btn inv-mode-btn ${inwardMode === 'DIRECT_ENTRY' ? 'btn-primary' : 'btn-outline'}`}
              style={{ fontWeight: inwardMode === 'DIRECT_ENTRY' ? '800' : '600' }}
            >
              <Truck size={16} />
              <span>Direct Entry (Unlinked / Emergency)</span>
            </button>
          </div>

          {/* PO SELECTOR DROPDOWNS WHEN PO_REQUIRED IS ACTIVE */}
          {inwardMode === 'PO_REQUIRED' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingTop: '0.4rem', borderTop: '1px dashed var(--border-color)', minWidth: 0 }}>
              {activePOs.length > 0 ? (
                <>
                  <div className="inv-grid-2col">
                    <div className="input-group" style={{ marginBottom: 0 }}>
                      <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-primary)', fontSize: '0.78rem' }}>
                        Select Active Issued Purchase Order (PO) *
                      </label>
                      <select
                        value={selectedPoId}
                        onChange={(e) => handlePoSelectionChange(e.target.value, 0)}
                        className="select-field"
                        style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-primary)' }}
                        required
                      >
                        {activePOs.map(po => {
                          const totalMT = (po.items || []).reduce((s, i) => s + (parseFloat(i.quantityMT) || 0), 0);
                          const recMT = (po.items || []).reduce((s, i) => s + (parseFloat(i.receivedMT) || 0), 0);
                          const remMT = Math.max(0, totalMT - recMT);

                          return (
                            <option key={po.id} value={po.id}>
                              {po.poNumber} — {po.vendorName} (Pending: {remMT.toFixed(1)} MT • {po.status})
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {currentPo && currentPo.items && currentPo.items.length > 0 && (
                      <div className="input-group" style={{ marginBottom: 0 }}>
                        <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-secondary)', fontSize: '0.78rem' }}>
                          Select PO Line Item to Receive ({currentPo.items.length} available) *
                        </label>
                        <select
                          value={selectedPoItemIndex}
                          onChange={(e) => handlePoSelectionChange(selectedPoId, parseInt(e.target.value) || 0)}
                          className="select-field"
                          style={{ fontSize: '0.8rem', borderColor: 'var(--accent-secondary)' }}
                        >
                          {currentPo.items.map((item, idx) => (
                            <option key={idx} value={idx}>
                              Item #{idx + 1}: {item.materialType || inferMaterialTypeFromGrade(item.grade, item.name)} ({item.grade} • {item.thickness} × {item.width}) — Ordered: {item.quantityMT} MT (Pending: {item.pendingMT !== undefined ? item.pendingMT : Math.max(0, (parseFloat(item.quantityMT) || 0) - (parseFloat(item.receivedMT) || 0)).toFixed(3)} MT)
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {currentPo && currentPoItem && (
                    <div className="inv-summary-preview" style={{
                      padding: '0.65rem 0.8rem',
                      backgroundColor: 'var(--status-success-bg)',
                      border: '1px solid var(--status-success-border)',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.76rem',
                    }}>
                      <div className="inv-summary-preview-left">
                        <span style={{ color: 'var(--status-success-text)', fontWeight: '800' }}>
                          📋 Linked to PO Ref: {currentPo.poNumber} ({currentPo.vendorName})
                        </span>
                        <div style={{ color: 'var(--text-secondary)', fontSize: '0.72rem', marginTop: '0.15rem' }}>
                          Steel Quality: <strong style={{ color: 'var(--accent-text)' }}>{currentPoItem.materialType || inferMaterialTypeFromGrade(currentPoItem.grade, currentPoItem.name)}</strong> • Steel Grade: <strong style={{ color: 'var(--cta-text)' }}>{currentPoItem.grade}</strong> ({currentPoItem.thickness} × {currentPoItem.width})
                        </div>
                      </div>
                      <div className="inv-summary-preview-right">
                        <span style={{ color: 'var(--text-muted)' }}>Pending Delivery:</span>{' '}
                        <strong style={{ color: 'var(--status-success-text)', fontSize: '0.88rem' }}>
                          {(Math.max(0, (parseFloat(currentPoItem.quantityMT) || 0) - (parseFloat(currentPoItem.receivedMT) || 0))).toFixed(3)} MT
                        </strong>
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="inv-alert-box" style={{
                  backgroundColor: 'var(--status-danger-bg)',
                  border: '1px solid var(--status-danger-border)',
                  color: 'var(--status-danger-text)',
                }}>
                  <AlertCircle size={18} />
                  <span>
                    ⚠️ No active issued Purchase Orders found! Please issue a Purchase Order in the Purchase Orders module before receiving stock.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* FORM FACTOR TOGGLE: COIL VS SHEET */}
        <div className="input-group">
          <label className="input-label" style={{ color: 'var(--accent-secondary)' }}>
            Select Material Form Factor *
          </label>
          <div className="inv-mode-toggle-grid">
            <button
              type="button"
              onClick={() => handleFormFactorChange('Coil')}
              className={`btn inv-mode-btn ${formFactor === 'Coil' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.6rem', minHeight: '40px' }}
            >
              <Layers size={18} />
              <span>Steel Coil</span>
            </button>

            <button
              type="button"
              onClick={() => handleFormFactorChange('Sheet')}
              className={`btn inv-mode-btn ${formFactor === 'Sheet' ? 'btn-primary' : 'btn-outline'}`}
              style={{ padding: '0.6rem', minHeight: '40px' }}
            >
              <Box size={18} />
              <span>Cut Steel Sheet</span>
            </button>
          </div>
        </div>

        {/* COIL NUMBER INPUT */}
        {formFactor === 'Coil' && (
          <div className="input-group">
            <label className="input-label" style={{ color: 'var(--accent-secondary)' }}>
              Coil Number *
            </label>
            <input
              type="text"
              value={coilNumberInput}
              onChange={(e) => setCoilNumberInput(e.target.value)}
              placeholder="Enter Coil Number (e.g. K-3183)"
              className="input-field"
              style={{ fontFamily: 'monospace', fontWeight: '700', fontSize: '1.05rem', color: 'var(--accent-primary)' }}
              required
            />
          </div>
        )}

        {/* MATERIAL TYPE DROPDOWN & GRADE DROPDOWN (AUTO-PICKED FROM PO) */}
        <div className="inv-grid-2col">
          <div className="input-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <label className="input-label" style={{ marginBottom: 0 }}>Steel Quality / Type *</label>
              {inwardMode === 'PO_REQUIRED' && currentPoItem && (
                <span style={{ fontSize: '0.68rem', color: 'var(--status-success-text)', fontWeight: '800' }}>✓ From PO</span>
              )}
            </div>
            <select
              value={materialType}
              onChange={(e) => setMaterialType(e.target.value)}
              className="select-field"
              style={{ fontWeight: '700' }}
            >
              {STEEL_MATERIAL_TYPES.map(m => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div className="input-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <label className="input-label" style={{ marginBottom: 0 }}>Steel Grade *</label>
              {inwardMode === 'PO_REQUIRED' && currentPoItem && (
                <span style={{ fontSize: '0.68rem', color: 'var(--status-success-text)', fontWeight: '800' }}>✓ From PO</span>
              )}
            </div>
            <select
              value={grade}
              onChange={(e) => setGrade(e.target.value)}
              className="select-field"
              style={{ fontWeight: '700' }}
            >
              {STEEL_GRADES.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
        </div>

        {/* DIMENSION INPUTS: THICKNESS, WIDTH, LENGTH (IF SHEET) */}
        <div
          className={formFactor === 'Sheet' ? 'inv-grid-3col' : 'inv-grid-2col'}
          style={{
            padding: '1rem',
            backgroundColor: 'var(--bg-input)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <div className="input-group">
            <label className="input-label">Thickness (mm) *</label>
            <input
              type="number"
              step="0.1"
              value={thickness}
              onChange={(e) => setThickness(e.target.value)}
              placeholder="e.g. 3.0"
              className="input-field"
              required
            />
          </div>

          <div className="input-group">
            <label className="input-label">Width (mm) *</label>
            <input
              type="number"
              value={width}
              onChange={(e) => setWidth(e.target.value)}
              placeholder="e.g. 1250"
              className="input-field"
              required
            />
          </div>

          {formFactor === 'Sheet' && (
            <div className="input-group">
              <label className="input-label">Length (mm) *</label>
              <input
                type="number"
                value={length}
                onChange={(e) => setLength(e.target.value)}
                placeholder="e.g. 2500"
                className="input-field"
                required
              />
            </div>
          )}
        </div>

        {/* WEIGHTS: BILLED WEIGHT (MANDATORY) VS ACTUAL WEIGHT (OPTIONAL) */}
        <div
          className="inv-grid-3col"
          style={{
            padding: '1rem',
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--bg-subtle-border)',
            borderRadius: 'var(--radius-md)',
          }}
        >
          <div className="input-group">
            <label className="input-label" style={{ color: 'var(--text-primary)', fontWeight: '700' }}>
              Billed Weight (CH.WT.) MT *
            </label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              value={billedWeight}
              onChange={(e) => setBilledWeight(e.target.value)}
              placeholder="e.g. 21.995"
              className="input-field"
              required
            />
          </div>

          <div className="input-group">
            <label className="input-label" style={{ color: 'var(--text-muted)' }}>
              Actual Weight (MT) (Optional)
            </label>
            <input
              type="number"
              step="0.001"
              value={actualWeight}
              onChange={(e) => setActualWeight(e.target.value)}
              placeholder="e.g. 21.945 (Optional)"
              className="input-field"
            />
          </div>

          <div className="input-group" style={{ justifyContent: 'center' }}>
            <label className="input-label" style={{ color: 'var(--text-muted)' }}>
              Calculated Weight Difference
            </label>
            <div style={{ 
              fontSize: '1.05rem', 
              fontWeight: '800', 
              color: weightDiff === null ? 'var(--text-muted)' : weightDiff > 0 ? 'var(--status-success-text)' : weightDiff < 0 ? 'var(--status-danger-text)' : 'var(--text-secondary)', 
              paddingTop: '0.3rem',
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.4rem'
            }}>
              {weightDiff === null ? (
                '0.000 MT'
              ) : weightDiff > 0 ? (
                <>
                  <span style={{ color: 'var(--status-success-text)' }}>+{weightDiff.toFixed(3)} MT</span>
                  <span style={{ fontSize: '0.68rem', padding: '0.12rem 0.4rem', borderRadius: '4px', backgroundColor: 'var(--status-success-bg)', color: 'var(--status-success-text)', fontWeight: '800' }}>
                    +Gain / Excess
                  </span>
                </>
              ) : weightDiff < 0 ? (
                <>
                  <span style={{ color: 'var(--status-danger-text)' }}>{weightDiff.toFixed(3)} MT</span>
                  <span style={{ fontSize: '0.68rem', padding: '0.12rem 0.4rem', borderRadius: '4px', backgroundColor: 'var(--status-danger-bg)', color: 'var(--status-danger-text)', fontWeight: '800' }}>
                    -Shortage / D.WT
                  </span>
                </>
              ) : (
                <span style={{ color: 'var(--status-success-text)' }}>0.000 MT (Exact)</span>
              )}
            </div>
          </div>
        </div>

        {/* BASIC RATE & REMARKS */}
        <div className="inv-grid-2col">
          <div className="input-group">
            <label className="input-label">Basic Rate (₹ INR / MT) *</label>
            <input
              type="number"
              step="100"
              value={basicRate}
              onChange={(e) => setBasicRate(e.target.value)}
              placeholder="e.g. 58500"
              className="input-field"
              required
            />
          </div>

          <div className="input-group">
            <label className="input-label">Remarks / TC Status</label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder=""
              className="input-field"
            />
          </div>
        </div>

        {/* SUPPLIER NAME & STORAGE AREA WITH 'OTHERS' OPTION */}
        <div className="inv-grid-2col">
          <div className="input-group">
            <label className="input-label">Supplier Name *</label>
            <input
              type="text"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="e.g. JSW Steel / Tata Steel / SAIL"
              className="input-field"
              required
            />
          </div>

          <div className="input-group">
            <label className="input-label">Storage Area / Location *</label>
            <select
              value={storageArea}
              onChange={(e) => setStorageArea(e.target.value)}
              className="select-field"
            >
              {STORAGE_LOCATIONS.map(loc => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
          </div>
        </div>

        {/* CUSTOM ADDRESS INPUT IF 'OTHERS' IS SELECTED */}
        {storageArea === 'Others' && (
          <div className="input-group">
            <label className="input-label" style={{ color: 'var(--accent-secondary)' }}>
              Enter Storage Location Address *
            </label>
            <textarea
              rows="2"
              value={customStorageArea}
              onChange={(e) => setCustomStorageArea(e.target.value)}
              placeholder="Enter complete stockyard or warehouse address..."
              className="textarea-field"
              required
            />
          </div>
        )}

        {/* SUMMARY PREVIEW CARD */}
        <div 
          className="glass-card inv-summary-preview" 
          style={{ 
            backgroundColor: 'var(--status-success-bg)',
            borderColor: 'var(--status-success-border)',
            fontSize: '0.85rem'
          }}
        >
          <div className="inv-summary-preview-left">
            <div style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
              {formFactor === 'Coil' ? (
                <>Coil No: <span style={{ color: 'var(--accent-text)' }}>{coilNumberInput || '____'}</span> • </>
              ) : null}
              Billed Wt: {parsedBilled} MT {weightDiff !== null && weightDiff !== 0 ? (weightDiff > 0 ? `(Diff: +${weightDiff.toFixed(3)} MT)` : `(D.WT: ${weightDiff.toFixed(3)} MT)`) : ''}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
              Specs: {thickness}mm x {width}mm {formFactor === 'Sheet' ? `x ${length}mm` : ''} | Grade: {grade} | Location: {activeStorageDisplay}
              {inwardMode === 'PO_REQUIRED' && currentPo && <> | PO: <strong style={{ color: 'var(--accent-text)' }}>{currentPo.poNumber}</strong></>}
            </div>
          </div>

          <div className="inv-summary-preview-right">
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>TOTAL VALUE</span>
            <div style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--status-success-text)' }}>
              {formatCurrency(parsedBilled * (parseFloat(basicRate) || 0))}
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
};
