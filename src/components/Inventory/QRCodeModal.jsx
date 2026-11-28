import React from 'react';
import { Modal } from '../UI/Modal';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, QrCode } from 'lucide-react';

export const QRCodeModal = ({ isOpen, onClose, product }) => {
  if (!product) return null;

  const coilNo = product.coilNo || `CL-${product.sku}`;
  const size = product.size || 'Standard Mill Size';
  const grade = product.grade || 'IS 2062 / Structural';
  const weight = product.weight || `${product.quantity} MT`;
  const date = product.date || product.lastUpdated?.slice(0, 10) || new Date().toISOString().slice(0, 10);
  const itemName = product.name;
  const location = product.location || 'Coil Yard Bay A';
  const supplier = product.supplier || 'Steel Plant Mill';

  // Human-Readable Formatted QR Payload (Clean scanned text for any smartphone camera)
  const qrPayload = `KASHI NATH STEELS FACTORY COIL TAG
================================
Coil No: ${coilNo}
Item: ${itemName}
Grade: ${grade}
Size: ${size}
Weight: ${weight}
Inward Date: ${date}
Mill/Supplier: ${supplier}
SKU Code: ${product.sku}
================================
KASHI NATH STEELS Tagging System`;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Coil / Sheet QR Code Identification Tag`}
      maxWidth="650px"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">
            Close
          </button>
          <button onClick={handlePrint} className="btn btn-primary">
            <Printer size={16} />
            <span>Print QR Tag Sticker</span>
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Printable Steel Coil Tag Banner */}
        <div 
          className="glass-card printable-tag" 
          style={{
            padding: '1.5rem',
            border: '2px solid var(--accent-primary)',
            backgroundColor: 'var(--bg-input)',
            borderRadius: 'var(--radius-lg)'
          }}
        >
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '0.75rem',
            marginBottom: '1rem'
          }}>
            <div>
              <div style={{ fontSize: '1.1rem', fontWeight: '800', color: 'var(--accent-primary)' }}>
                KASHI NATH STEELS FACTORY TAG
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Coil / Sheet Inventory Identification System
              </div>
            </div>
            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
              {product.category}
            </span>
          </div>

          <div className="inv-qr-layout">
            {/* QR Code Container */}
            <div 
              style={{
                padding: '0.75rem',
                backgroundColor: '#ffffff',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'var(--shadow-md)',
                flexShrink: 0
              }}
            >
              <QRCodeSVG
                value={qrPayload}
                size={140}
                level="H"
                includeMargin={true}
              />
            </div>

            {/* Coil Attributes Grid */}
            <div className="inv-qr-attrs">
              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>
                  COIL NO / BATCH
                </span>
                <span style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-secondary)', fontSize: '0.95rem' }}>
                  {coilNo}
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>
                  INWARD / PROD DATE
                </span>
                <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                  {date}
                </span>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>
                  ITEM DESCRIPTION
                </span>
                <span style={{ fontWeight: '800', color: 'var(--text-primary)' }}>
                  {itemName}
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>
                  DIMENSIONS / SIZE
                </span>
                <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>
                  {size}
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>
                  STEEL GRADE
                </span>
                <span style={{ fontWeight: '700', color: 'var(--status-warning-text)' }}>
                  {grade}
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block' }}>
                  COIL WEIGHT
                </span>
                <span style={{ fontWeight: '800', color: 'var(--status-success-text)', fontSize: '0.95rem' }}>
                  {weight}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Formatted Scanned QR Preview Box */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <label style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <QrCode size={14} /> HUMAN-READABLE SCANNED TEXT FORMAT (ANY SMARTPHONE)
          </label>
          <pre 
            style={{
              padding: '0.85rem',
              backgroundColor: 'var(--bg-primary)',
              color: 'var(--accent-secondary)',
              fontSize: '0.78rem',
              fontFamily: 'monospace',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--border-color)',
              overflowX: 'auto',
              maxHeight: '140px',
              whiteSpace: 'pre-wrap'
            }}
          >
            {qrPayload}
          </pre>
        </div>
      </div>
    </Modal>
  );
};
