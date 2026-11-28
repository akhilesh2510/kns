import React from 'react';
import { Modal } from '../UI/Modal';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, QrCode } from 'lucide-react';
import { formatCurrency, formatDate } from '../../utils/formatters';

export const OrderQRCodeModal = ({ isOpen, onClose, order }) => {
  if (!order) return null;

  const creditDays = (order.creditPeriodDays !== undefined && order.creditPeriodDays !== null && !isNaN(parseInt(order.creditPeriodDays))) 
    ? parseInt(order.creditPeriodDays) 
    : 30;
  const dueDateStr = creditDays === 0 ? 'Immediate / Advance' : (order.dueDate ? formatDate(order.dueDate) : `${creditDays} Days Credit`);

  const formattedItems = order.items.map(i => {
    const type = i.orderType || 'Coils';
    const spec = type === 'Sheets' 
      ? `${i.thickness || '1.2mm'}x${i.width || '1250mm'}x${i.length || '2500mm'}`
      : type === 'Slit Coils'
      ? `${i.thickness || '2.5mm'}x${i.width || '150mm'}`
      : i.coilNo || i.sku;
    const dispatched = parseFloat(i.dispatchedQty) || 0;
    const remaining = Math.max(0, (parseFloat(i.quantity) || 0) - dispatched);
    return `- ${type}: ${i.name} (${spec}) | Disp: ${dispatched.toFixed(2)}MT / Ord: ${i.quantity}MT (Remaining: ${remaining.toFixed(2)}MT)`;
  }).join('\n');

  const latestVehicle = order.vehicleDetails || {};
  const pastTripsCount = order.dispatches?.length || 0;

  // Human-Readable Scanned Payload for Smartphones & Readers
  const qrPayload = `KASHI NATH STEELS FACTORY DISPATCH GATE PASS
===========================================
Order ID: ${order.id}
Customer: ${order.customerName}
Dispatch Status: ${order.status} (${pastTripsCount} Trip(s) Logged)
Latest Truck: ${latestVehicle.vehicleNo || 'N/A'} (Driver: ${latestVehicle.driverName || 'N/A'})
Total Order Value: ${formatCurrency(order.totalAmount)}
Credit Period: ${creditDays === 0 ? 'Immediate / Advance (0 Days)' : `${creditDays} Days`} (Due: ${dueDateStr.slice(0, 11)})
Ship To Address: ${order.shippingAddress || 'Plant Gate Dispatch'}
-------------------------------------------
ITEM FULFILLMENT STATUS:
${formattedItems}
===========================================
KASHI NATH STEELS Security Gate Clearance Pass`;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Order Dispatch QR Gate Pass — ${order.id}`}
      maxWidth="720px"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">
            Close
          </button>
          <button onClick={handlePrint} className="btn btn-primary">
            <Printer size={16} />
            <span>Print Dispatch Gate Pass Tag</span>
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Printable Gate Pass Header Container */}
        <div 
          className="glass-card printable-tag" 
          style={{
            padding: '1.5rem',
            border: '2px solid var(--accent-primary)',
            backgroundColor: 'var(--bg-input)',
            borderRadius: 'var(--radius-lg)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem'
          }}
        >
          {/* Header */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid var(--border-color)',
            paddingBottom: '0.75rem'
          }}>
            <div>
              <div style={{ fontSize: '1.15rem', fontWeight: '800', color: 'var(--accent-primary)', letterSpacing: '0.5px' }}>
                KASHI NATH STEELS FACTORY GATE PASS & LORRY RECEIPT
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                Security Clearance & Order Dispatch QR Code Tag
              </div>
            </div>
            <span className={`badge ${
              order.status === 'Completed' || order.status === 'Delivered' ? 'badge-success' :
              order.status === 'Partially Dispatched' ? 'badge-warning' :
              order.status === 'Ready for Dispatch' ? 'badge-info' : 'badge-warning'
            }`} style={{ 
              fontSize: '0.75rem', 
              padding: '0.3rem 0.6rem',
              backgroundColor: order.status === 'Partially Dispatched' ? 'var(--cta-bg)' : undefined,
              color: order.status === 'Partially Dispatched' ? 'var(--cta-text)' : undefined,
              borderColor: order.status === 'Partially Dispatched' ? 'var(--cta-border)' : undefined
            }}>
              {order.status}
            </span>
          </div>

          {/* Balanced Side-by-Side QR & Metadata Layout */}
          <div style={{ 
            display: 'grid', 
            gridTemplateColumns: '170px 1fr', 
            gap: '1.5rem', 
            alignItems: 'center' 
          }}>
            {/* Centered QR Code Box */}
            <div 
              style={{
                padding: '0.85rem',
                backgroundColor: '#ffffff',
                borderRadius: 'var(--radius-md)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: 'var(--shadow-md)',
                border: '1px solid #cbd5e1'
              }}
            >
              <QRCodeSVG
                value={qrPayload}
                size={145}
                level="H"
                includeMargin={false}
              />
              <span style={{ fontSize: '0.65rem', fontWeight: '700', color: '#475569', marginTop: '0.5rem', textTransform: 'uppercase' }}>
                Scan for Security Pass
              </span>
            </div>

            {/* Structured Metadata Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem 1rem', fontSize: '0.85rem' }}>
              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                  ORDER ID
                </span>
                <span style={{ fontWeight: '800', fontFamily: 'monospace', color: 'var(--accent-primary)', fontSize: '0.95rem' }}>
                  {order.id}
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                  CREDIT PERIOD / DUE DATE
                </span>
                <span style={{ fontWeight: '700', color: 'var(--accent-secondary)' }}>
                  {creditDays} Days ({dueDateStr.slice(0, 11)})
                </span>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                  DEALER / CUSTOMER NAME
                </span>
                <span style={{ fontWeight: '800', color: 'var(--text-primary)' }}>
                  {order.customerName}
                </span>
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                  SHIP TO DELIVERY SITE ADDRESS
                </span>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {order.shippingAddress}
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                  DISPATCH VOLUME
                </span>
                <span style={{ fontWeight: '800', color: 'var(--text-primary)' }}>
                  {order.items.reduce((s, i) => s + i.quantity, 0)} MT Total
                </span>
              </div>

              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: '700', color: 'var(--text-muted)', display: 'block', textTransform: 'uppercase' }}>
                  TOTAL VALUE (INR)
                </span>
                <span style={{ fontWeight: '800', color: 'var(--status-success-text)', fontSize: '0.95rem' }}>
                  {formatCurrency(order.totalAmount)}
                </span>
              </div>
            </div>
          </div>

          {/* Itemized Dispatch List */}
          <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
            <div style={{ fontSize: '0.72rem', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
              Dispatch Line Items Included in Rake / Trailer:
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.8rem' }}>
              {order.items.map((item, idx) => {
                const total = parseFloat(item.quantity) || 0;
                const disp = parseFloat(item.dispatchedQty) || 0;
                const rem = Math.max(0, parseFloat((total - disp).toFixed(3)));
                return (
                  <div key={idx} style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'space-between', 
                    padding: '0.4rem 0.75rem', 
                    backgroundColor: 'var(--bg-surface-muted)',
                    border: '1px solid var(--border-color)',
                    borderRadius: 'var(--radius-sm)',
                    flexWrap: 'wrap',
                    gap: '0.4rem'
                  }}>
                    <span>
                      <strong>{item.orderType || 'Coil'}:</strong> {item.name} ({item.coilNo || item.sku})
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.76rem' }}>
                      <span style={{ fontWeight: '700', color: 'var(--status-success-text)' }}>
                        Disp: {disp.toFixed(2)} MT
                      </span>
                      <span style={{ color: rem > 0 ? 'var(--cta-text)' : 'var(--status-success-text)', fontWeight: '700' }}>
                        (Bal: {rem.toFixed(2)} MT / Total: {total.toFixed(2)} MT)
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Formatted Scanned QR Preview */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <label style={{ fontSize: '0.78rem', fontWeight: '700', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <QrCode size={14} /> SCANNED TEXT FORMAT DISPLAYED ON MOBILE SCANNER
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
