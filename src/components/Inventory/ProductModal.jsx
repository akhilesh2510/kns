import React, { useState, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { generateSKU, inferMaterialTypeFromGrade } from '../../utils/formatters';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';
import { useDialog } from '../../context/DialogContext';
import { Sparkles, QrCode, Trash2 } from 'lucide-react';
import { STEEL_GRADES, STEEL_MATERIAL_TYPES } from './ReceiveStockModal';
import { AccessRestrictedBanner } from '../UI/AccessRestrictedAlert';

export const ProductModal = ({ isOpen, onClose, onSave, onDelete, product = null, categories = [], rejectedOrder = null }) => {
  const { isAdmin, isPurchase, isManager, hasPermission, showAccessRestricted } = useAuth();
  const { showToast, resubmitRejectedOrder } = useDb();
  const { confirm } = useDialog();
  const canViewCost = hasPermission('VIEW_COST_PRICE');
  const canEdit = isAdmin || isPurchase || isManager;
  const isEditRestricted = !canEdit;
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    sku: '',
    name: '',
    category: categories[0] || 'Coils',
    coilNo: '',
    size: '',
    grade: '',
    materialType: 'Hot Rolled (HR)',
    weight: '',
    date: new Date().toISOString().slice(0, 10),
    description: '',
    quantity: 10,
    minThreshold: 5,
    unitPrice: 58000.00,
    costPrice: 47000.00,
    supplier: '',
    location: ''
  });

  useEffect(() => {
    if (product) {
      setFormData({
        sku: product.sku || '',
        name: product.name || '',
        category: product.category || categories[0] || 'Coils',
        coilNo: product.coilNo || `CL-${product.sku}`,
        size: product.size || '3.0mm x 1250mm x C',
        grade: product.grade || 'IS 2062 E250',
        materialType: product.materialType || inferMaterialTypeFromGrade(product.grade, product.name) || 'Hot Rolled (HR)',
        weight: product.weight || `${product.quantity} MT`,
        date: product.date || product.lastUpdated?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        description: product.description || '',
        quantity: product.quantity ?? 10,
        minThreshold: product.minThreshold ?? 5,
        unitPrice: product.unitPrice ?? 58000.00,
        costPrice: product.costPrice ?? 47000.00,
        supplier: product.supplier || '',
        location: product.location || ''
      });
    } else {
      const defaultCategory = categories[0] || 'Coils';
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      setFormData({
        sku: generateSKU(defaultCategory, 'Steel Coil'),
        name: '',
        category: defaultCategory,
        coilNo: `CL-2026-${randomNum}`,
        size: '3.0mm x 1250mm x C',
        grade: 'IS 2062 E250',
        weight: '25.0 MT',
        date: new Date().toISOString().slice(0, 10),
        description: '',
        quantity: 25,
        minThreshold: 5,
        unitPrice: 58500.00,
        costPrice: 47500.00,
        supplier: 'Hot Strip Mill',
        location: 'Coil Yard Bay A-1'
      });
    }
  }, [product, categories, isOpen]);

  const handleChange = (e) => {
    const { name, value, type } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'number' ? parseFloat(value) || 0 : value
    }));
  };

  const handleGenerateSKU = () => {
    setFormData(prev => ({
      ...prev,
      sku: generateSKU(formData.category, formData.name || 'COIL')
    }));
  };

  const handleSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!formData.name.trim()) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please enter item name.'
      });
      return;
    }

    if (isEditRestricted) {
      showAccessRestricted('Access Restricted: Only Purchase and Admin can edit data. Sales role cannot save modifications.');
      return;
    }

    const payload = { ...formData };
    if (!payload.thickness && payload.size) {
      const tm = String(payload.size).match(/([\d.]+)\s*mm/i);
      if (tm) payload.thickness = parseFloat(tm[1]);
    }
    if (!payload.width && payload.size) {
      const wm = String(payload.size).match(/[\d.]+\s*mm\s*[x×]\s*([\d.]+)\s*mm/i);
      if (wm) payload.width = parseFloat(wm[1]);
    }
    payload.thickness = payload.thickness || 3.0;
    payload.width = payload.width || 1250;
    payload.materialType = payload.materialType || (payload.name && payload.name.includes('CR') ? 'Cold Rolled (CR)' : 'Hot Rolled (HR)');

    if (rejectedOrder) {
      setIsSubmitting(true);
      try {
        const updatedOrderData = {
          ...(rejectedOrder.orderData || {}),
          proposedData: payload,
          originalData: rejectedOrder.orderData?.originalData || product || {},
        };
        const res = await resubmitRejectedOrder(rejectedOrder.rejectedId, updatedOrderData);
        if (res && res.success) {
          showToast({
            type: 'success',
            title: 'Edit Resubmitted for Approval',
            message: `Inventory edit for ${payload.name} resubmitted for Admin approval.`,
          });
          onClose();
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (onSave) {
      onSave(payload);
    }
    onClose();
  };

  const modalTitle = rejectedOrder
    ? `Resubmit Inventory Edit — ${rejectedOrder.referenceId}`
    : product
    ? isAdmin
      ? 'Edit Steel Coil / Sheet Item'
      : 'Request Inventory Edit (Admin Approval Required)'
    : 'Add New Coil / Sheet Material';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={modalTitle}
      maxWidth="720px"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center' }}>
          <div>
            {product && onDelete && canEdit && !rejectedOrder && (
              <button 
                type="button" 
                onClick={async () => {
                  const confirmMsg = isAdmin
                    ? `Are you sure you want to permanently delete ${product.name}? This will remove it from MongoDB.`
                    : `Submit deletion request for ${product.name}? This will require Administrator approval before being removed from stock.`;

                  const ok = await confirm({
                    title: isAdmin ? 'Delete Item' : 'Request Item Deletion',
                    message: confirmMsg,
                    confirmText: isAdmin ? 'Delete Item' : 'Submit Deletion Request',
                    variant: 'danger'
                  });
                  if (ok) {
                    onDelete(product.id, product.name);
                    onClose();
                  }
                }} 
                className="btn btn-danger"
                style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem', fontWeight: '800', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Trash2 size={15} /> {isAdmin ? 'Delete Item' : 'Request Deletion'}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" onClick={onClose} className="btn btn-secondary" disabled={isSubmitting}>
              Cancel
            </button>
            <button 
              type="button" 
              onClick={handleSubmit} 
              disabled={isEditRestricted || isSubmitting}
              className="btn btn-primary"
              style={isEditRestricted ? { opacity: 0.5, cursor: 'not-allowed' } : { fontWeight: '800' }}
              title={isEditRestricted ? "Access Restricted: Sales cannot edit" : ""}
            >
              {isSubmitting
                ? 'Submitting...'
                : rejectedOrder
                ? 'Resubmit Edit for Approval'
                : product
                ? isAdmin
                  ? 'Update Material'
                  : 'Submit Edit for Admin Approval'
                : 'Create & Generate QR'}
            </button>
          </div>
        </div>
      }
    >
      {rejectedOrder && (
        <div
          style={{
            padding: '0.85rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--status-danger-bg)',
            border: '1px solid var(--status-danger-border)',
            color: 'var(--status-danger-text)',
            marginBottom: '1rem',
            fontSize: '0.84rem',
          }}
        >
          <div style={{ fontWeight: 800, marginBottom: '0.2rem' }}>
            Admin Rejection Remarks (Revision #{rejectedOrder.revisionNumber || 1}):
          </div>
          <div>"{rejectedOrder.rejectionRemarks || 'Please review and correct the proposed details.'}"</div>
        </div>
      )}

      {!isAdmin && canEdit && !rejectedOrder && product && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'rgba(59, 130, 246, 0.12)',
            border: '1px solid rgba(59, 130, 246, 0.3)',
            color: 'var(--accent-text)',
            marginBottom: '1rem',
            fontSize: '0.82rem',
          }}
        >
          ℹ️ <strong>Approval Gated:</strong> Edits submitted by the Purchase role will enter the Admin Approval Queue. The official inventory record remains unchanged until approved.
        </div>
      )}

      {isEditRestricted && (
        <div style={{ marginBottom: '1.25rem' }}>
          <AccessRestrictedBanner customText="Access Restricted: Only Purchase and Admin roles can edit or request modifications to inventory items." />
        </div>
      )}
      <form className="inv-grid-2col">
        {/* Item Name */}
        <div className="input-group" style={{ gridColumn: '1 / -1' }}>
          <label className="input-label">Steel Item Description *</label>
          <input
            type="text"
            name="name"
            value={formData.name}
            onChange={handleChange}
            placeholder="e.g. Hot Rolled (HR) Steel Coil"
            className="input-field"
            required
          />
        </div>

        {/* Category */}
        <div className="input-group">
          <label className="input-label">Category *</label>
          <select
            name="category"
            value={formData.category}
            onChange={handleChange}
            className="select-field"
          >
            {categories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>

        {/* SKU Code */}
        <div className="input-group">
          <label className="input-label">SKU Code</label>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <input
              type="text"
              name="sku"
              value={formData.sku}
              onChange={handleChange}
              className="input-field"
              required
            />
            <button
              type="button"
              onClick={handleGenerateSKU}
              className="btn btn-secondary"
              title="Auto-Generate SKU"
              style={{ padding: '0.6rem' }}
            >
              <Sparkles size={16} />
            </button>
          </div>
        </div>

        {/* QR SPECIFIC FIELDS BANNER */}
        <div style={{
          gridColumn: '1 / -1',
          padding: '0.8rem 1rem',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--bg-subtle-border)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem'
        }}>
          <QrCode size={20} color="var(--accent-primary)" />
          <div style={{ fontSize: '0.82rem', fontWeight: '700', color: 'var(--text-primary)' }}>
            Coil QR Code Identification Attributes
          </div>
        </div>

        {/* Coil No */}
        <div className="input-group">
          <label className="input-label">Coil No / Batch No *</label>
          <input
            type="text"
            name="coilNo"
            value={formData.coilNo}
            onChange={handleChange}
            placeholder="e.g. CL-HR-2026-901"
            className="input-field"
            required
          />
        </div>

        {/* Size / Dimensions */}
        <div className="input-group">
          <label className="input-label">Size / Dimensions *</label>
          <input
            type="text"
            name="size"
            value={formData.size}
            onChange={handleChange}
            placeholder="e.g. 3.0mm x 1250mm x C"
            className="input-field"
            required
          />
        </div>

        {/* Grade */}
        <div className="input-group">
          <label className="input-label">Steel Grade *</label>
          <input
            type="text"
            name="grade"
            value={formData.grade}
            onChange={handleChange}
            placeholder="e.g. IS 2062 E250 / IS 513 CRCA / CRFH"
            className="input-field"
            list="product-modal-steel-grades"
            required
          />
          <datalist id="product-modal-steel-grades">
            {STEEL_GRADES.map(g => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </div>

        {/* Steel Quality / Material Type */}
        <div className="input-group">
          <label className="input-label">Steel Quality / Product Type *</label>
          <select
            name="materialType"
            value={formData.materialType || 'Hot Rolled (HR)'}
            onChange={handleChange}
            className="input-field"
          >
            {STEEL_MATERIAL_TYPES.map(m => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        {/* Weight */}
        <div className="input-group">
          <label className="input-label">Coil Weight / Piece Weight *</label>
          <input
            type="text"
            name="weight"
            value={formData.weight}
            onChange={handleChange}
            placeholder="e.g. 24.5 MT"
            className="input-field"
            required
          />
        </div>

        {/* Inward Date */}
        <div className="input-group">
          <label className="input-label">Inward / Production Date *</label>
          <input
            type="date"
            name="date"
            value={formData.date}
            onChange={handleChange}
            className="input-field"
            required
          />
        </div>

        {/* Total Quantity MT */}
        <div className="input-group">
          <label className="input-label">Total Stock Volume (MT)</label>
          <input
            type="number"
            name="quantity"
            min="0"
            value={formData.quantity}
            onChange={handleChange}
            className="input-field"
          />
        </div>

        {/* Unit Price */}
        <div className="input-group">
          <label className="input-label">Unit Rate (₹ INR / MT)</label>
          <input
            type="number"
            step="100"
            name="unitPrice"
            min="0"
            value={formData.unitPrice}
            onChange={handleChange}
            className="input-field"
          />
        </div>

        {/* Cost Price */}
        {canViewCost && (
          <div className="input-group">
            <label className="input-label">Unit Cost Basis (₹ INR / MT)</label>
            <input
              type="number"
              step="100"
              name="costPrice"
              min="0"
              value={formData.costPrice}
              onChange={handleChange}
              className="input-field"
            />
          </div>
        )}

        {/* Supplier */}
        <div className="input-group">
          <label className="input-label">Mill / Supplier</label>
          <input
            type="text"
            name="supplier"
            value={formData.supplier}
            onChange={handleChange}
            placeholder="e.g. Rourkela Hot Strip Mill"
            className="input-field"
          />
        </div>

        {/* Yard Location */}
        <div className="input-group">
          <label className="input-label">Stockyard Location</label>
          <input
            type="text"
            name="location"
            value={formData.location}
            onChange={handleChange}
            placeholder="e.g. Coil Yard Bay B-2"
            className="input-field"
          />
        </div>

        {/* Description */}
        <div className="input-group" style={{ gridColumn: '1 / -1' }}>
          <label className="input-label">Product Specifications & Notes</label>
          <textarea
            name="description"
            rows="2"
            value={formData.description}
            onChange={handleChange}
            placeholder="Key mill specs, coil condition..."
            className="textarea-field"
          />
        </div>
      </form>
    </Modal>
  );
};
