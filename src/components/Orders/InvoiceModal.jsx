import React from 'react';
import { Modal } from '../UI/Modal';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { Printer, Calendar, Clock, MapPin, Building2 } from 'lucide-react';

export const InvoiceModal = ({ isOpen, onClose, order }) => {
  if (!order) return null;

  const handlePrint = () => {
    window.print();
  };

  const subtotal = order.totalAmount;
  const gstAmount = Math.round(subtotal * 0.18); // GST @ 18%
  const grandTotal = subtotal + gstAmount;

  const creditDays = order.creditPeriodDays ?? 30;
  const dueDateStr = order.dueDate ? formatDate(order.dueDate) : '30 Days From Invoice';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Steel Tax Invoice & Dispatch Note — ${order.id}`}
      maxWidth="780px"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">
            Close
          </button>
          <button onClick={handlePrint} className="btn btn-primary">
            <Printer size={16} />
            <span>Print Tax Invoice & Gate Pass</span>
          </button>
        </>
      }
    >
      <div className="printable-invoice" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid var(--border-color)', paddingBottom: '1rem' }}>
          <div>
            <h2 style={{ fontSize: '1.4rem', fontWeight: '800', color: 'var(--accent-primary)' }}>
              TAX INVOICE & DISPATCH MEMO
            </h2>
            <div style={{ fontSize: '0.88rem', fontWeight: '700', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
              IspatSteel Manufacturing Plant Ltd.
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              GSTIN: 27AAACI1234H1Z5 • Steel Complex Road, Industrial Area, MH - 400001
            </div>
          </div>

          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1rem', fontWeight: '800', color: 'var(--text-primary)' }}>
              {order.id}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Date: {formatDate(order.createdAt)}
            </div>
            <span className={`badge ${
              order.status === 'Completed' || order.status === 'Delivered' ? 'badge-success' :
              order.status === 'Pending' ? 'badge-warning' :
              order.status === 'Processing' ? 'badge-info' : 'badge-danger'
            }`} style={{ marginTop: '0.4rem' }}>
              Status: {order.status}
            </span>
          </div>
        </div>

        {/* CREDIT PERIOD & PAYMENT DUE DATE BANNER */}
        <div 
          style={{
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--bg-subtle-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.82rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent-primary)', fontWeight: '700' }}>
            <Clock size={16} />
            <span>CREDIT PERIOD: {creditDays === 0 ? 'Immediate / Advance LC' : `${creditDays} Days Credit`}</span>
          </div>
          <div style={{ color: 'var(--text-primary)', fontWeight: '700' }}>
            EXPECTED PAYMENT DUE DATE: <span style={{ color: 'var(--accent-secondary)' }}>{dueDateStr}</span>
          </div>
        </div>

        {/* BILLING ADDRESS VS SHIP TO ADDRESS */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.85rem' }}>
          <div style={{ padding: '0.85rem', backgroundColor: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Building2 size={15} /> REGISTERED BILLING ADDRESS:
            </div>
            <div style={{ fontWeight: '700', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span>{order.customerName}</span>
              {order.customerNumber && (
                <span className="badge badge-info" style={{ fontFamily: 'monospace', fontSize: '0.72rem', padding: '0.1rem 0.35rem' }}>
                  {order.customerNumber}
                </span>
              )}
            </div>
            {order.gstNumber && (
              <div style={{ color: 'var(--accent-primary)', fontSize: '0.78rem', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                GSTIN: {order.gstNumber}
              </div>
            )}
            <div style={{ color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
              {order.billingAddress || 'Dealer Registered Office Address'}
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.3rem' }}>
              Contact: {order.customerEmail || 'N/A'} • {order.customerPhone || 'N/A'}
            </div>
          </div>

          <div style={{ padding: '0.85rem', backgroundColor: 'var(--bg-input)', borderRadius: 'var(--radius-md)' }}>
            <div style={{ fontWeight: '700', color: 'var(--text-secondary)', marginBottom: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <MapPin size={15} /> SHIP TO DELIVERY DESTINATION:
            </div>
            <div style={{ color: 'var(--text-primary)' }}>
              {order.shippingAddress || 'Plant Gate Dispatch'}
            </div>
          </div>
        </div>

        {/* ITEMIZED ORDER TABLE WITH RATE, LOADING, FREIGHT & SPECS */}
        <div className="table-container">
          <table className="custom-table">
            <thead>
              <tr>
                <th>Type & Specifications</th>
                <th>Coil No / Specs</th>
                <th style={{ textAlign: 'right' }}>Weight (MT)</th>
                <th style={{ textAlign: 'right' }}>Basic Rate</th>
                <th style={{ textAlign: 'right' }}>Loading / Freight</th>
                <th style={{ textAlign: 'right' }}>Total (INR)</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, index) => {
                const basicRate = item.basicRate || item.unitPrice;
                const loadingExp = item.loadingExpense || 0;
                const freight = item.freight || 0;
                const netRate = basicRate + loadingExp + freight;
                const lineTotal = item.quantity * netRate;

                const specDisplay = item.orderType === 'Sheets' 
                  ? `${item.thickness || '1.2mm'} x ${item.width || '1250mm'} x ${item.length || '2500mm'}`
                  : item.orderType === 'Slit Coils'
                  ? `${item.thickness || '2.5mm'} x ${item.width || '150mm'}`
                  : item.coilNo || 'Coil Spec';

                return (
                  <tr key={index}>
                    <td>
                      <div style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{item.name}</div>
                      <span className="badge badge-warning" style={{ fontSize: '0.65rem' }}>{item.orderType || 'Coils'}</span>
                    </td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--accent-secondary)' }}>
                      {specDisplay}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '800' }}>{item.quantity} MT</td>
                    <td style={{ textAlign: 'right' }}>{formatCurrency(basicRate)}</td>
                    <td style={{ textAlign: 'right', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      +{formatCurrency(loadingExp)} Load<br/>+{formatCurrency(freight)} Frt
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '800' }}>{formatCurrency(lineTotal)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* FINANCIAL TOTALS FOOTER */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.5rem' }}>
          <div style={{ width: '320px', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
              <span>Taxable Subtotal:</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
              <span>Integrated GST (18%):</span>
              <span>{formatCurrency(gstAmount)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.15rem', fontWeight: '800', borderTop: '1px solid var(--border-color)', paddingTop: '0.5rem', color: 'var(--accent-primary)' }}>
              <span>Total Payable (INR):</span>
              <span>{formatCurrency(grandTotal)}</span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
