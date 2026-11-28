import React from 'react';
import { Modal } from '../UI/Modal';
import { formatCurrency, formatDate } from '../../utils/formatters';
import { generateSalesOrderPDF } from '../../utils/pdfGenerator';
import { 
  Printer, 
  Download, 
  Clock, 
  MapPin, 
  Building2, 
  FileText, 
  ShieldCheck
} from 'lucide-react';

export const SalesOrderPrintModal = ({ isOpen, onClose, order }) => {
  if (!order) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = () => {
    generateSalesOrderPDF(order);
  };

  const subtotal = order.totalAmount || 0;
  const gstRate = 18;
  const gstAmount = Math.round(subtotal * 0.18);
  const grandTotal = subtotal + gstAmount;

  const creditDays = (order.creditPeriodDays !== undefined && order.creditPeriodDays !== null && !isNaN(parseInt(order.creditPeriodDays)))
    ? parseInt(order.creditPeriodDays)
    : 30;

  const dueDateStr = order.dueDate ? formatDate(order.dueDate) : (creditDays === 0 ? 'Immediate / Upon Dispatch' : `${creditDays} Days From Order`);

  const totalMT = (order.items || []).reduce((sum, item) => sum + (parseFloat(item.quantity) || 0), 0);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Sales Order Confirmation & Proforma — ${order.id}`}
      maxWidth="860px"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">
            Close
          </button>
          <button onClick={handleDownloadPdf} className="btn btn-outline" style={{ borderColor: 'var(--accent-border)', color: 'var(--accent-text)', gap: '0.4rem' }}>
            <Download size={16} />
            <span>Download SO PDF</span>
          </button>
          <button onClick={handlePrint} className="btn btn-primary" style={{ gap: '0.4rem' }}>
            <Printer size={16} />
            <span>Print Sales Order</span>
          </button>
        </>
      }
    >
      <div className="printable-sales-order" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        
        {/* Company Letterhead Banner */}
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          borderBottom: '2px solid var(--border-color)',
          paddingBottom: '1rem',
          flexWrap: 'wrap',
          gap: '1rem'
        }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-sm)',
                backgroundColor: 'var(--accent-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--btn-primary-text)'
              }}>
                <FileText size={18} />
              </div>
              <h2 style={{ fontSize: '1.3rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.02em' }}>
                KASHI NATH STEEL PRODUCTS PVT LTD
              </h2>
            </div>
            <div style={{ fontSize: '0.85rem', fontWeight: '700', color: 'var(--accent-primary)', marginTop: '0.25rem' }}>
              OFFICIAL SALES ORDER &amp; PROFORMA CONFIRMATION
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.15rem', maxWidth: '520px', lineHeight: '1.4' }}>
              D-34/1, Yadav Nagar, Bulandshahr Road Industrial area, Ghaziabad, Uttar Pradesh, 201009<br />
              <strong>GSTIN:</strong> 09AAJCK8938R1ZB • <strong>Email:</strong> sales@kashinathsteels.com • <strong>Tel:</strong> +91 9891117879
            </div>
          </div>

          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.25rem' }}>
            <div style={{
              backgroundColor: 'var(--bg-subtle)',
              border: '1px solid var(--bg-subtle-border)',
              padding: '0.35rem 0.75rem',
              borderRadius: 'var(--radius-sm)',
              fontFamily: 'monospace',
              fontSize: '1rem',
              fontWeight: '800',
              color: 'var(--accent-text)'
            }}>
              SO: {order.id}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Order Date: <strong>{formatDate(order.createdAt)}</strong>
            </div>
          </div>
        </div>

        {/* Credit & Payment Terms Banner */}
        <div 
          style={{
            padding: '0.75rem 1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--bg-subtle-border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.84rem',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--accent-primary)', fontWeight: '700' }}>
            <Clock size={16} />
            <span>CREDIT TERMS: {creditDays === 0 ? 'Immediate / Advance LC' : `${creditDays} Days Commercial Credit`}</span>
          </div>
          <div style={{ color: 'var(--text-primary)', fontWeight: '700' }}>
            PAYMENT DUE: <span style={{ color: 'var(--accent-secondary)' }}>{dueDateStr}</span>
          </div>
        </div>

        {/* Customer & Shipping Addresses */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
          <div style={{ padding: '0.85rem 1rem', backgroundColor: 'var(--bg-input)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
            <div style={{ fontWeight: '700', color: 'var(--accent-primary)', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              <Building2 size={15} /> Buyer / Bill To:
            </div>
            <div style={{ fontWeight: '800', color: 'var(--text-primary)', fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
              <span>{order.customerName}</span>
              {order.customerNumber && (
                <span className="badge badge-info" style={{ fontFamily: 'monospace', fontSize: '0.72rem', padding: '0.1rem 0.35rem' }}>
                  {order.customerNumber}
                </span>
              )}
            </div>
            {order.gstNumber && (
              <div style={{ color: 'var(--accent-primary)', fontSize: '0.78rem', fontFamily: 'monospace', marginTop: '0.2rem' }}>
                <strong>GSTIN:</strong> {order.gstNumber}
              </div>
            )}
            <div style={{ color: 'var(--text-secondary)', marginTop: '0.25rem', lineHeight: '1.4' }}>
              {order.billingAddress || 'Registered Office Address'}
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.4rem' }}>
              <strong>Contact:</strong> {order.customerEmail || 'N/A'} • {order.customerPhone || 'N/A'}
            </div>
          </div>

          <div style={{ padding: '0.85rem 1rem', backgroundColor: 'var(--bg-input)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
            <div style={{ fontWeight: '700', color: 'var(--accent-secondary)', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              <MapPin size={15} /> Ship To / Delivery Site:
            </div>
            <div style={{ fontWeight: '800', color: 'var(--text-primary)', fontSize: '0.92rem' }}>
              {order.customerName}
            </div>
            <div style={{ color: 'var(--text-secondary)', marginTop: '0.25rem', lineHeight: '1.4' }}>
              {order.shippingAddress || 'Plant Gate Dispatch / Site Delivery'}
            </div>
          </div>
        </div>

        {/* Itemized Steel Line Items Table */}
        <div className="table-container" style={{ borderRadius: 'var(--radius-md)', overflowX: 'auto' }}>
          <table className="custom-table" style={{ width: '100%', fontSize: '0.84rem' }}>
            <thead>
              <tr>
                <th style={{ width: '35px' }}>#</th>
                <th>Material &amp; Type</th>
                <th>Specifications / Coil No</th>
                <th style={{ textAlign: 'right' }}>Weight (MT)</th>
                <th style={{ textAlign: 'right' }}>Basic Rate</th>
                <th style={{ textAlign: 'right' }}>Freight / Load</th>
                <th style={{ textAlign: 'right' }}>Line Total (INR)</th>
              </tr>
            </thead>
            <tbody>
              {(order.items || []).map((item, index) => {
                const qty = parseFloat(item.quantity) || 0;
                const basicRate = parseFloat(item.basicRate) || parseFloat(item.unitPrice) || 0;
                const loadingExp = parseFloat(item.loadingExpense) || 0;
                const freight = parseFloat(item.freight) || 0;
                const netRate = basicRate + loadingExp + freight;
                const lineTotal = qty * netRate;

                const type = item.orderType || 'Coils';
                const specDisplay = type === 'Sheets' 
                  ? `${item.thickness || '1.2mm'} x ${item.width || '1250mm'} x ${item.length || '2500mm'}`
                  : type === 'Slit Coils'
                  ? `${item.thickness || '2.5mm'} x ${item.width || '150mm'}`
                  : (item.coilNo ? `${item.coilNo} (${item.thickness || '3.0mm'})` : (item.sku || 'Standard Coil Spec'));

                return (
                  <tr key={index}>
                    <td style={{ textAlign: 'center', color: 'var(--text-muted)' }}>{index + 1}</td>
                    <td>
                      <div style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{item.name}</div>
                      <span className={`badge ${
                        type === 'Sheets' ? 'badge-info' :
                        type === 'Slit Coils' ? 'badge-warning' : 'badge-primary'
                      }`} style={{ fontSize: '0.65rem', padding: '0.1rem 0.4rem', marginTop: '0.2rem' }}>
                        {type}
                      </span>
                    </td>
                    <td style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--accent-secondary)' }}>
                      {specDisplay}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '800' }}>
                      {qty.toFixed(3)} MT
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      {formatCurrency(basicRate)}
                    </td>
                    <td style={{ textAlign: 'right', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {loadingExp > 0 || freight > 0 ? (
                        <>
                          {loadingExp > 0 && `+${formatCurrency(loadingExp)} Load`}
                          {loadingExp > 0 && freight > 0 && <br />}
                          {freight > 0 && `+${formatCurrency(freight)} Frt`}
                        </>
                      ) : (
                        'Included'
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: '800', color: 'var(--text-primary)' }}>
                      {formatCurrency(lineTotal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: '700', borderTop: '2px solid var(--border-color)', backgroundColor: 'var(--bg-surface-muted)' }}>
                <td colSpan={3} style={{ textAlign: 'right' }}>
                  TOTAL ORDER QUANTITY:
                </td>
                <td style={{ textAlign: 'right', color: 'var(--accent-primary)', fontWeight: '800' }}>
                  {totalMT.toFixed(3)} MT
                </td>
                <td colSpan={2} style={{ textAlign: 'right' }}>
                  SUBTOTAL BASIC:
                </td>
                <td style={{ textAlign: 'right', fontWeight: '800' }}>
                  {formatCurrency(subtotal)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Commercial Instructions & Financial Summary */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: '1.25rem',
          alignItems: 'start'
        }}>
          {/* Terms Box */}
          <div style={{
            padding: '0.85rem 1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-input)',
            border: '1px solid var(--border-color)',
            fontSize: '0.78rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.35rem'
          }}>
            <div style={{ fontWeight: '700', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <ShieldCheck size={14} color="var(--status-success-text)" />
              <span>COMMERCIAL TERMS &amp; CONDITIONS:</span>
            </div>
            <div style={{ color: 'var(--text-secondary)', lineHeight: '1.4' }}>
              1. <strong>Weighbridge:</strong> Factory weighbridge slips are final and binding for billing.<br />
              2. <strong>Certification:</strong> Material Test Certificates (MTC) compliant with BIS 2062 provided upon dispatch.<br />
              3. <strong>Payment:</strong> Invoices overdue past credit period attract interest @ 18% p.a.<br />
              4. <strong>Jurisdiction:</strong> Disputes subject to Ghaziabad / Delhi NCR jurisdiction.
            </div>
            {order.notes && (
              <div style={{ marginTop: '0.4rem', padding: '0.4rem 0.6rem', borderRadius: 'var(--radius-sm)', backgroundColor: 'var(--cta-bg)', border: '1px solid var(--cta-border)', color: 'var(--cta-text)' }}>
                <strong>Customer Note:</strong> {order.notes}
              </div>
            )}
          </div>

          {/* Financial Calculation Column */}
          <div style={{
            padding: '0.85rem 1rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-input)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.45rem',
            fontSize: '0.88rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
              <span>Taxable Subtotal:</span>
              <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{formatCurrency(subtotal)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
              <span>Integrated GST ({gstRate}%):</span>
              <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{formatCurrency(gstAmount)}</span>
            </div>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '1.15rem',
              fontWeight: '800',
              borderTop: '1px solid var(--border-color)',
              paddingTop: '0.5rem',
              marginTop: '0.2rem',
              color: 'var(--accent-primary)'
            }}>
              <span>Total Payable (INR):</span>
              <span>{formatCurrency(grandTotal)}</span>
            </div>
          </div>
        </div>

        {/* Authorization Signatures */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr 1fr',
          gap: '1rem',
          paddingTop: '1.5rem',
          borderTop: '1px dashed var(--border-color)',
          textAlign: 'center',
          fontSize: '0.78rem',
          color: 'var(--text-secondary)'
        }}>
          <div>
            <div style={{ height: '32px' }}></div>
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.35rem', fontWeight: '700' }}>
              Prepared By (Sales Desk)
            </div>
          </div>
          <div>
            <div style={{ height: '32px' }}></div>
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.35rem', fontWeight: '700' }}>
              Verified By Accounts
            </div>
          </div>
          <div>
            <div style={{ height: '32px' }}></div>
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '0.35rem', fontWeight: '700', color: 'var(--accent-primary)' }}>
              Authorized Signatory (Kashi Nath Steel Products Pvt Ltd)
            </div>
          </div>
        </div>

      </div>
    </Modal>
  );
};
