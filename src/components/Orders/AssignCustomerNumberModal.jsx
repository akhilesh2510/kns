import React, { useState, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { useOrders } from '../../context/OrderContext';
import { useDb } from '../../context/DbContext';
import { MAX_GST_LENGTH, sanitizeGstNumber } from '../../utils/formatters';
import { SearchableSelect } from '../UI/SearchableSelect';
import { Users, CheckCircle2, Building, ShieldCheck, MapPin } from 'lucide-react';

export const AssignCustomerNumberModal = ({ isOpen, onClose, order }) => {
  const { customers = [], assignCustomerNumber } = useOrders();
  const { showToast } = useDb();

  const [selectedCustNum, setSelectedCustNum] = useState('');
  const [customCustNum, setCustomCustNum] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [billingAddress, setBillingAddress] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [mode, setMode] = useState('select'); // 'select' | 'new'

  useEffect(() => {
    if (isOpen && order) {
      const existingNum = order.customerNumber || '';
      setSelectedCustNum(existingNum);
      setCustomCustNum('');
      setCustomerName(order.customerName || '');
      setGstNumber(sanitizeGstNumber(order.gstNumber || ''));
      setBillingAddress(order.billingAddress || '');
      setShippingAddress(order.shippingAddress || order.billingAddress || '');
      setPhone(order.customerPhone || '');
      setEmail(order.customerEmail || '');

      // Check if existing customer matches
      const match = (customers || []).find(c => 
        (existingNum && c.customerNumber === existingNum) ||
        (order.customerName && c.customerName.toLowerCase() === order.customerName.toLowerCase())
      );
      if (match) {
        setSelectedCustNum(match.customerNumber);
        if (!order.gstNumber && match.gstNumber) setGstNumber(sanitizeGstNumber(match.gstNumber));
        if (!order.billingAddress && match.billingAddress) setBillingAddress(match.billingAddress);
        setMode('select');
      } else if (existingNum) {
        setCustomCustNum(existingNum);
        setMode('new');
      } else {
        setMode('select');
      }
    }
  }, [isOpen, order, customers]);

  const handleSelectCustomer = (custNum) => {
    setSelectedCustNum(custNum);
    const match = (customers || []).find(c => c.customerNumber === custNum);
    if (match) {
      setCustomerName(match.customerName || '');
      setGstNumber(sanitizeGstNumber(match.gstNumber || ''));
      setBillingAddress(match.billingAddress || '');
      setShippingAddress(match.shippingAddress || match.billingAddress || '');
      setPhone(match.customerPhone || '');
      setEmail(match.customerEmail || '');
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    if (!order) return;

    const finalNumber = mode === 'select' ? selectedCustNum : customCustNum.trim().toUpperCase();
    if (!finalNumber) {
      showToast({
        type: 'error',
        title: 'Validation Error',
        message: 'Please select or specify a Customer Number / Code.'
      });
      return;
    }

    assignCustomerNumber(order.id, finalNumber, {
      customerName: customerName.trim(),
      gstNumber: sanitizeGstNumber(gstNumber),
      billingAddress: billingAddress.trim(),
      shippingAddress: shippingAddress.trim() || billingAddress.trim(),
      customerPhone: phone.trim(),
      customerEmail: email.trim()
    });

    onClose();
  };

  if (!order) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Assign Customer Number — Order ${order.id}`}
      maxWidth="620px"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button onClick={handleSave} className="btn btn-cta">
            <CheckCircle2 size={16} />
            <span>Link Customer &amp; Save Details</span>
          </button>
        </>
      }
    >
      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
        {/* Order Reference Box */}
        <div style={{
          padding: '0.85rem 1rem',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--bg-subtle)',
          border: '1px solid var(--bg-subtle-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem'
        }}>
          <div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Target Order Reference</div>
            <div style={{ fontSize: '0.95rem', fontWeight: '800', color: 'var(--text-primary)' }}>
              {order.id} — <span style={{ color: 'var(--accent-primary)' }}>{order.customerName}</span>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Current Code</div>
            <span className="badge badge-info" style={{ fontSize: '0.78rem' }}>
              {order.customerNumber || 'Not Yet Assigned'}
            </span>
          </div>
        </div>

        {/* Mode Selector */}
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={() => setMode('select')}
            className={`btn ${mode === 'select' ? 'btn-primary' : 'btn-outline'}`}
            style={{ flex: 1, padding: '0.45rem', fontSize: '0.82rem', fontWeight: '700' }}
          >
            <Building size={14} />
            <span>Select Existing Customer Code</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('new')}
            className={`btn ${mode === 'new' ? 'btn-primary' : 'btn-outline'}`}
            style={{ flex: 1, padding: '0.45rem', fontSize: '0.82rem', fontWeight: '700' }}
          >
            <ShieldCheck size={14} />
            <span>Assign New Customer Code</span>
          </button>
        </div>

        {/* Customer Number Selection or Custom Input */}
        {mode === 'select' ? (
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontWeight: '700', fontSize: '0.84rem' }}>
              Registered Customer Master Code *
            </label>
            <SearchableSelect
              options={(customers || []).map(c => ({
                value: c.customerNumber || c.customerCode,
                label: `${c.customerNumber || c.customerCode} — ${c.customerName}`,
                customerCode: c.customerCode || c.customerNumber,
                customerName: c.customerName,
                state: c.state,
                gstin: c.gstNumber || c.gstin,
                raw: c
              }))}
              value={selectedCustNum}
              onChange={(val, opt) => {
                setSelectedCustNum(val);
                if (opt?.raw) {
                  const match = opt.raw;
                  setCustomerName(match.customerName || '');
                  setGstNumber(sanitizeGstNumber(match.gstNumber || match.gstin || ''));
                  setBillingAddress(match.billingAddress || match.address || '');
                  setShippingAddress(match.shippingAddress || match.address || match.billingAddress || '');
                  setPhone(match.customerPhone || '');
                  setEmail(match.customerEmail || '');
                } else {
                  handleSelectCustomer(val);
                }
              }}
              placeholder="Search Customer Code or Name (849 records)..."
              inputStyle={{ fontWeight: '800', fontFamily: 'monospace' }}
            />
          </div>
        ) : (
          <div className="input-group" style={{ marginBottom: 0 }}>
            <label className="input-label" style={{ fontWeight: '700', fontSize: '0.84rem' }}>
              Assign New Customer Code *
            </label>
            <input
              type="text"
              value={customCustNum}
              onChange={(e) => setCustomCustNum(e.target.value.toUpperCase())}
              placeholder="e.g. CUST-1007"
              className="input-field"
              style={{ fontWeight: '800', height: '40px', fontSize: '0.88rem', fontFamily: 'monospace', textTransform: 'uppercase' }}
              required
            />
          </div>
        )}

        {/* Customer Details Summary / Editable Fields */}
        <div className="glass-card" style={{ padding: '1rem', backgroundColor: 'var(--bg-input)' }}>
          <div style={{ fontSize: '0.8rem', fontWeight: '800', color: 'var(--text-secondary)', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <MapPin size={14} color="var(--accent-primary)" /> Linked Customer Profile Information
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', marginBottom: '0.75rem' }}>
            <div>
              <label className="input-label" style={{ fontSize: '0.75rem' }}>Customer / Company Name</label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="input-field"
                style={{ height: '36px', fontSize: '0.84rem', fontWeight: '700' }}
                required
              />
            </div>
            <div>
              <label className="input-label" style={{ fontSize: '0.75rem', display: 'flex', justifyContent: 'space-between' }}>
                <span>GSTIN Number</span>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>({gstNumber.length}/{MAX_GST_LENGTH})</span>
              </label>
              <input
                type="text"
                maxLength={MAX_GST_LENGTH}
                value={gstNumber}
                onChange={(e) => setGstNumber(sanitizeGstNumber(e.target.value))}
                placeholder="15-digit GSTIN (Max 15 chars)"
                className="input-field"
                style={{ height: '36px', fontSize: '0.84rem', fontFamily: 'monospace', textTransform: 'uppercase' }}
              />
            </div>
          </div>

          <div style={{ marginBottom: '0.75rem' }}>
            <label className="input-label" style={{ fontSize: '0.75rem' }}>Registered Billing Address</label>
            <textarea
              rows="2"
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
              className="textarea-field"
              style={{ fontSize: '0.82rem', padding: '0.5rem 0.75rem' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label className="input-label" style={{ fontSize: '0.75rem' }}>Contact Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98..."
                className="input-field"
                style={{ height: '36px', fontSize: '0.82rem' }}
              />
            </div>
            <div>
              <label className="input-label" style={{ fontSize: '0.75rem' }}>Contact Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="dealer@..."
                className="input-field"
                style={{ height: '36px', fontSize: '0.82rem' }}
              />
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
};
