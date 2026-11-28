import React, { useState, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { useInventory } from '../../context/InventoryContext';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { saveLedgerOverride, saveDeletedLedgerKey } from '../../utils/sheetsLedger';
import { Edit3, CheckCircle2, Save } from 'lucide-react';
import { AccessRestrictedBanner } from '../UI/AccessRestrictedAlert';

export const EditLedgerItemModal = ({ isOpen, onClose, ledgerRow, onSaved }) => {
  const { updateProduct } = useInventory();
  const { showToast } = useDb();
  const { showAccessRestricted } = useAuth();
  // Inventory cannot be edited by anybody
  const isRestricted = true;

  const [desc, setDesc] = useState(ledgerRow?.desc || 'HR SHEET');
  const [thk, setThk] = useState(ledgerRow?.thk || '1.6');
  const [width, setWidth] = useState(ledgerRow?.width || '1250');
  const [length, setLength] = useState(ledgerRow?.length || '2500');
  const [openingPcs, setOpeningPcs] = useState((ledgerRow?.openingPcs || 0).toString());

  useEffect(() => {
    if (ledgerRow) {
      setDesc(ledgerRow.desc || 'HR SHEET');
      setThk(ledgerRow.thk || '1.6');
      setWidth(ledgerRow.width || '1250');
      setLength(ledgerRow.length || '2500');
      setOpeningPcs((ledgerRow.openingPcs || 0).toString());
    }
  }, [ledgerRow]);

  if (!ledgerRow) return null;

  const handleSubmit = (e) => {
    e.preventDefault();

    if (isRestricted) {
      showAccessRestricted('Access Restricted: Inventory cannot be edited by anybody. Inventory records are protected against modifications.', 'Inventory Protected');
      return;
    }

    const cleanThk = thk.trim() || '1.6';
    const cleanWidth = width.trim() || '1250';
    const cleanLength = length.trim() || '2500';
    const cleanDesc = desc.trim().toUpperCase() || 'HR SHEET';
    const cleanOpeningPcs = parseInt(openingPcs) || 0;
    const category = cleanDesc.includes('SLIT') ? 'Slit Coils' : 'Sheets';

    const oldKey = ledgerRow.rowKey || `${ledgerRow.desc}_${ledgerRow.thk}_${ledgerRow.width}_${ledgerRow.length}`;
    const newKey = `${cleanDesc}_${cleanThk}_${cleanWidth}_${cleanLength}`;

    // 1. If key changed (e.g. thickness or desc edited), remove old key
    if (oldKey !== newKey) {
      saveDeletedLedgerKey(oldKey);
    }

    // 2. Save new override entry
    saveLedgerOverride(newKey, {
      desc: cleanDesc,
      thk: cleanThk,
      width: cleanWidth,
      length: cleanLength,
      openingPcs: cleanOpeningPcs,
      category
    });

    // 3. Update associated inventory products if present
    if (ledgerRow.itemIds && ledgerRow.itemIds.length > 0) {
      const formattedSize = cleanLength === 'Coil'
        ? `${cleanThk}mm x ${cleanWidth}mm x Continuous (C)`
        : `${cleanThk}mm x ${cleanWidth}mm x ${cleanLength}mm`;

      ledgerRow.itemIds.forEach(id => {
        updateProduct(id, {
          name: `${cleanDesc} (${cleanThk}mm x ${cleanWidth}mm)`,
          size: formattedSize,
          category
        });
      });
    }

    showToast({
      type: 'update',
      collection: 'products',
      title: 'Sheet Ledger Item Updated',
      message: `Desc: ${cleanDesc} | Spec: ${cleanThk}mm x ${cleanWidth}mm x ${cleanLength} | Opening Pcs: ${cleanOpeningPcs}`
    });
    if (onSaved) onSaved();
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`✏️ Edit Sheet Ledger Item (${ledgerRow.desc})`} maxWidth="580px">
      {isRestricted && (
        <div style={{ marginBottom: '1.25rem' }}>
          <AccessRestrictedBanner customText="Access Restricted: Inventory cannot be edited by anybody. Inventory records are protected against modifications." />
        </div>
      )}
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
        
        <div className="input-group" style={{ marginBottom: 0 }}>
          <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-primary)' }}>
            Material Description (Type) *
          </label>
          <select
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            className="input-field"
            style={{ fontWeight: '800' }}
          >
            <option value="HR SHEET">HR SHEET (Hot Rolled Sheet)</option>
            <option value="CR SHEET">CR SHEET (Cold Rolled Sheet)</option>
            <option value="CRCA SHEET">CRCA SHEET (Cold Rolled Close Annealed)</option>
            <option value="GP SHEET">GP SHEET (Galvanized Plain Sheet)</option>
            <option value="SLIT COIL">SLIT COIL (Slit Strip Coil)</option>
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.8rem' }}>
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Thickness (THK mm) *</label>
            <input
              type="text"
              value={thk}
              onChange={(e) => setThk(e.target.value)}
              placeholder="e.g. 1.6"
              className="input-field"
              required
            />
          </div>

          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label">Width (mm) *</label>
            <input
              type="text"
              value={width}
              onChange={(e) => setWidth(e.target.value)}
              placeholder="e.g. 1250"
              className="input-field"
              required
            />
          </div>

          {!desc.includes('SLIT') ? (
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label">Length (mm) *</label>
              <input
                type="text"
                value={length}
                onChange={(e) => setLength(e.target.value)}
                placeholder="e.g. 2500"
                className="input-field"
                required
              />
            </div>
          ) : (
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label className="input-label" style={{ color: 'var(--text-muted)' }}>Form Factor</label>
              <div style={{ padding: '0.45rem', fontSize: '0.8rem', color: 'var(--cta-text)', fontWeight: '800', backgroundColor: 'var(--cta-bg)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--cta-border)' }}>
                Continuous Slit Coil (No Length)
              </div>
            </div>
          )}
        </div>

        <div style={{
          padding: '0.85rem',
          borderRadius: 'var(--radius-sm)',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--bg-subtle-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.4rem'
        }}>
          <label className="input-label" style={{ fontWeight: '800', color: 'var(--accent-primary)', marginBottom: 0 }}>
            Opening Balance Quantity (Pieces / Nos.) *
          </label>
          <input
            type="number"
            min="0"
            value={openingPcs}
            onChange={(e) => setOpeningPcs(e.target.value)}
            className="input-field"
            style={{ fontWeight: '800', fontSize: '1rem', color: 'var(--accent-primary)' }}
            required
          />
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            Baseline opening stock balance at start of today's plant shift.
          </span>
        </div>

        {/* Buttons */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
          <button type="button" onClick={onClose} className="btn btn-outline">
            Cancel
          </button>
          <button 
            type="submit" 
            disabled={isRestricted}
            className="btn btn-primary" 
            style={{ 
              padding: '0.55rem 1.1rem', 
              gap: '0.4rem',
              ...(isRestricted ? { opacity: 0.5, cursor: 'not-allowed' } : {})
            }}
            title={isRestricted ? "Access Restricted: Sales cannot edit" : ""}
          >
            <Save size={16} />
            <span>Save Ledger Changes</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
