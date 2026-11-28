import React, { useState, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { Plus, Minus, AlertTriangle } from 'lucide-react';
import { isCoilProduct } from '../../context/InventoryContext';

export const StockAdjustModal = ({ isOpen, onClose, onConfirm, product }) => {
  const [adjustment, setAdjustment] = useState(0);

  useEffect(() => {
    setAdjustment(0);
  }, [product, isOpen]);

  if (!product) return null;

  const isCoil = isCoilProduct(product);
  const currentQty = parseFloat(product.quantity) || 0;
  const minAdjustment = -currentQty;
  const newQty = Math.max(0, parseFloat((currentQty + adjustment).toFixed(3)));

  const handleApply = () => {
    if (adjustment === 0) return onClose();
    onConfirm(product.id, adjustment, 'Manual stock adjustment', 'Inventory Manager');
    setAdjustment(0);
    onClose();
  };

  const isMinusDisabled = adjustment <= minAdjustment;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Adjust Stock Count"
      maxWidth="480px"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button onClick={handleApply} className="btn btn-primary">
            Apply Stock Change
          </button>
        </>
      }
    >
      <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
        <div>
          <h4 style={{ fontSize: '1.1rem', fontWeight: '700', color: 'var(--text-primary)' }}>
            {product.name}
          </h4>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              SKU: {product.sku}
            </span>
            {isCoil && (
              <span className="badge badge-warning" style={{ fontSize: '0.72rem', padding: '0.15rem 0.4rem' }}>
                Discrete Coil
              </span>
            )}
          </div>
        </div>

        {/* Quantity Display Box */}
        <div 
          className="glass-card" 
          style={{ 
            padding: '1.5rem', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'space-around',
            backgroundColor: 'var(--bg-input)'
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--text-muted)' }}>
              CURRENT STOCK
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: '800', color: 'var(--text-primary)' }}>
              {currentQty} MT
            </div>
          </div>

          <div style={{ fontSize: '1.5rem', color: 'var(--text-muted)' }}>→</div>

          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--accent-secondary)' }}>
              UPDATED STOCK
            </div>
            <div style={{ fontSize: '1.8rem', fontWeight: '800', color: newQty === 0 ? 'var(--status-danger-text)' : 'var(--accent-secondary)' }}>
              {newQty} MT
            </div>
          </div>
        </div>

        {/* Coil Depletion Warning Notice */}
        {isCoil && newQty === 0 && (
          <div style={{
            backgroundColor: 'var(--status-danger-bg)',
            border: '1px solid var(--status-danger-border)',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.65rem',
            color: 'var(--status-danger-text)',
            fontSize: '0.82rem',
            textAlign: 'left'
          }}>
            <AlertTriangle size={22} style={{ flexShrink: 0 }} />
            <span>
              <strong>Coil Stock Depleted:</strong> Reducing stock to <strong>0 MT</strong> indicates this coil is fully processed or sold. It will be <strong>removed from active inventory stock</strong> upon applying.
            </span>
          </div>
        )}

        {/* Quick Stepper Buttons with Non-Negative Clamping */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.75rem' }}>
          <button 
            type="button" 
            onClick={() => setAdjustment(prev => Math.max(minAdjustment, prev - 5))}
            className="btn btn-secondary"
            disabled={isMinusDisabled}
            title={isMinusDisabled ? "Stock cannot be negative" : "Decrease by 5 MT"}
          >
            -5
          </button>
          <button 
            type="button" 
            onClick={() => setAdjustment(prev => Math.max(minAdjustment, prev - 1))}
            className="btn btn-secondary"
            disabled={isMinusDisabled}
            title={isMinusDisabled ? "Stock cannot be negative" : "Decrease by 1 MT"}
          >
            <Minus size={16} />
          </button>
          <div style={{ fontSize: '1.2rem', fontWeight: '800', minWidth: '60px' }}>
            {adjustment > 0 ? `+${adjustment}` : adjustment} MT
          </div>
          <button 
            type="button" 
            onClick={() => setAdjustment(prev => prev + 1)}
            className="btn btn-secondary"
            title="Increase by 1 MT"
          >
            <Plus size={16} />
          </button>
          <button 
            type="button" 
            onClick={() => setAdjustment(prev => prev + 5)}
            className="btn btn-secondary"
            title="Increase by 5 MT"
          >
            +5
          </button>
        </div>
      </div>
    </Modal>
  );
};

