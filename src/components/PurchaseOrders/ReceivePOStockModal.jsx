import React, { useState } from 'react';
import { Modal } from '../UI/Modal';
import { usePurchaseOrders } from '../../context/PurchaseOrderContext';
import { useInventory } from '../../context/InventoryContext';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { PackageCheck, Layers, Calendar, MapPin, FileText, CheckCircle2 } from 'lucide-react';
import { inferMaterialTypeFromGrade } from '../../utils/formatters';

export const ReceivePOStockModal = ({ isOpen, onClose, purchaseOrder }) => {
  const { receivePOItemStock } = usePurchaseOrders();
  const { submitInwardForApproval } = useInventory();
  const { currentUser, isAdmin } = useAuth();
  const { showToast } = useDb();

  const [selectedItemIndex, setSelectedItemIndex] = useState(0);
  const [receivedMT, setReceivedMT] = useState('');
  const [coilNo, setCoilNo] = useState('');
  const [heatNumber, setHeatNumber] = useState('');
  const [supplierInvoice, setSupplierInvoice] = useState('');
  const [location, setLocation] = useState('Coil Yard Bay A');

  if (!purchaseOrder || !purchaseOrder.items || purchaseOrder.items.length === 0) return null;

  const currentItem = purchaseOrder.items[selectedItemIndex] || purchaseOrder.items[0];
  const orderedQty = parseFloat(currentItem.quantityMT) || 0;
  const alreadyReceived = parseFloat(currentItem.receivedMT) || 0;
  const remainingExpectedMT = Math.max(0, parseFloat((orderedQty - alreadyReceived).toFixed(3)));

  const handleSelectLineItem = (idx) => {
    setSelectedItemIndex(idx);
    const item = purchaseOrder.items[idx];
    if (item) {
      const ord = parseFloat(item.quantityMT) || 0;
      const rec = parseFloat(item.receivedMT) || 0;
      const rem = Math.max(0, parseFloat((ord - rec).toFixed(3)));
      setReceivedMT(rem > 0 ? rem.toString() : ord.toString());
      setCoilNo('');
      setHeatNumber(`HT-${Math.floor(10000 + Math.random() * 90000)}`);
      setSupplierInvoice(purchaseOrder.poNumber || `INV-${Date.now()}`);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();

    const wt = parseFloat(receivedMT) || 0;
    if (wt <= 0) {
      showToast({ type: 'warning', title: 'Invalid Weight', message: 'Please enter a valid received weight (MT) greater than 0.' });
      return;
    }

    const inwardDetails = {
      receivedMT: wt,
      coilNo: coilNo.trim(),
      heatNumber: heatNumber.trim(),
      supplierInvoice: supplierInvoice.trim(),
      location: location.trim(),
      materialType: currentItem.materialType || inferMaterialTypeFromGrade(currentItem.grade, currentItem.name),
      grade: currentItem.grade,
      category: currentItem.category,
      thickness: currentItem.thickness,
      width: currentItem.width
    };

    if (!isAdmin) {
      submitInwardForApproval({
        mode: 'PO_LINKED',
        poId: purchaseOrder.id,
        poNumber: purchaseOrder.poNumber,
        vendorName: purchaseOrder.vendorName,
        itemIndex: selectedItemIndex,
        itemLabel: `${currentItem.thickness || ''} × ${currentItem.width || ''} (${currentItem.grade || currentItem.category || 'Material'})`,
        inwardDetails,
        summaryWeightMT: wt,
        coilNo: inwardDetails.coilNo || `PENDING-${purchaseOrder.poNumber}`,
        location: inwardDetails.location,
        submittedBy: currentUser ? { id: currentUser.id, name: currentUser.name, role: currentUser.role } : null
      });
      showToast({
        type: 'info',
        title: 'Inward Submitted for Admin Approval',
        message: `Inward shipment (${wt.toFixed(3)} MT for ${purchaseOrder.poNumber}) submitted to Admin for approval.`
      });
      onClose();
      return;
    }

    receivePOItemStock(purchaseOrder.id, selectedItemIndex, inwardDetails);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`📥 Inward Received Steel to Inventory (${purchaseOrder.poNumber})`} maxWidth="650px">
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
        {!isAdmin && (
          <div style={{
            padding: '0.7rem 0.9rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--cta-bg)',
            border: '1px solid var(--cta-border)',
            color: 'var(--cta-text)',
            fontSize: '0.8rem',
            fontWeight: '700'
          }}>
            ⏳ Admin Approval Required: PO inward shipments logged by Purchase must be approved by Admin before adding stock or updating PO received weight.
          </div>
        )}
        
        {/* Vendor & PO Summary Banner */}
        <div style={{
          padding: '0.85rem',
          borderRadius: 'var(--radius-sm)',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--bg-subtle-border)',
          fontSize: '0.8rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.35rem'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: 'var(--accent-text)', fontSize: '0.9rem' }}>
              Supplier: {purchaseOrder.vendorName}
            </strong>
            <span className="badge badge-info">{purchaseOrder.status}</span>
          </div>
          <div style={{ color: 'var(--text-secondary)' }}>
            PO Ref: <strong>{purchaseOrder.poNumber}</strong> • Delivery Destination: <strong>{purchaseOrder.deliveryLocation}</strong>
          </div>
        </div>

        {/* Select Line Item if PO has multiple items */}
        {purchaseOrder.items.length > 1 && (
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-secondary)' }}>
              Select PO Line Item Received:
            </label>
            <select
              value={selectedItemIndex}
              onChange={(e) => handleSelectLineItem(parseInt(e.target.value) || 0)}
              className="input-field"
              style={{ fontWeight: '700', cursor: 'pointer' }}
            >
              {purchaseOrder.items.map((item, idx) => (
                <option key={idx} value={idx}>
                  Line #{idx + 1}: {item.name} ({item.grade} • {item.thickness} × {item.width}) — Ordered: {item.quantityMT} MT (Received: {item.receivedMT || 0} MT)
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Item Specification Card */}
        <div style={{
          padding: '0.75rem',
          borderRadius: 'var(--radius-sm)',
          backgroundColor: 'var(--status-success-bg)',
          border: '1px solid var(--status-success-border)',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
          gap: '0.5rem',
          fontSize: '0.78rem'
        }}>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Steel Quality:</span>{' '}
            <strong style={{ color: 'var(--accent-text)' }}>
              {currentItem.materialType || inferMaterialTypeFromGrade(currentItem.grade, currentItem.name)}
            </strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Steel Grade:</span>{' '}
            <strong style={{ color: 'var(--cta-text)' }}>{currentItem.grade}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Dimensions:</span>{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{currentItem.thickness} × {currentItem.width}</strong>
          </div>
          <div>
            <span style={{ color: 'var(--text-muted)' }}>Pending Delivery:</span>{' '}
            <strong style={{ color: remainingExpectedMT > 0 ? 'var(--cta-text)' : 'var(--status-success-text)' }}>{remainingExpectedMT.toFixed(3)} MT</strong>
          </div>
        </div>

        {/* Inward Quantity & Master Coil Parameters Form */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '0.85rem' }}>
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontWeight: '800', color: 'var(--status-success-text)' }}>
              Weighed Received Weight (MT) *
            </label>
            <input
              type="number"
              step="0.001"
              min="0.001"
              value={receivedMT || remainingExpectedMT.toString()}
              onChange={(e) => setReceivedMT(e.target.value)}
              placeholder="e.g. 24.500"
              className="input-field"
              style={{ fontWeight: '800', fontSize: '0.95rem', color: 'var(--status-success-text)' }}
              required
            />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-text)' }}>
              Assigned Master Coil No. *
            </label>
            <input
              type="text"
              value={coilNo}
              onChange={(e) => setCoilNo(e.target.value)}
              placeholder="Enter Master Coil Number (e.g. CL-HR-2026-908)"
              className="input-field"
              style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-text)' }}
              required
            />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Mill Heat Number</label>
            <input
              type="text"
              value={heatNumber || `HT-${Math.floor(10000 + Math.random() * 90000)}`}
              onChange={(e) => setHeatNumber(e.target.value)}
              placeholder="e.g. HT-99401"
              className="input-field"
              style={{ fontFamily: 'monospace' }}
            />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Supplier Invoice / Advice No.</label>
            <input
              type="text"
              value={supplierInvoice || purchaseOrder.poNumber}
              onChange={(e) => setSupplierInvoice(e.target.value)}
              placeholder="e.g. INV/SAIL/9901"
              className="input-field"
            />
          </div>
        </div>

        <div className="input-group" style={{ marginBottom: 0 }}>
          <label className="input-label">Storage Storage Yard / Bay Location</label>
          <input
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="e.g. Coil Yard Bay A-3"
            className="input-field"
          />
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button
            type="submit"
            className={`btn ${isAdmin ? 'btn-success' : 'btn-warning'}`}
            style={{
              padding: '0.55rem 1.1rem',
              gap: '0.4rem'
            }}
          >
            <PackageCheck size={16} />
            <span>{isAdmin ? 'Confirm Inward to Active Stock' : 'Submit Inward for Admin Approval'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
