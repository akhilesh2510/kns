import React, { useState } from 'react';
import { useOrders } from '../../context/OrderContext';
import { useAuth } from '../../context/AuthContext';
import { Truck, CheckCircle2, X, ArrowRight, PackageCheck } from 'lucide-react';
import { formatCurrency } from '../../utils/formatters';

export const DispatchNotificationBanner = ({ onOpenDispatchModal }) => {
  const { orders, checkMaterialAvailability } = useOrders();
  const { isAdmin, canCreateDeliveryOrder } = useAuth();
  const [isDismissed, setIsDismissed] = useState(false);

  // Find orders that are ready for dispatch (all materials in stock, status not completed/cancelled)
  const readyOrders = orders.filter(order => {
    if (order.status === 'Completed' || order.status === 'Delivered' || order.status === 'Cancelled') return false;
    const { isFullyAvailable } = checkMaterialAvailability(order.items);
    return isFullyAvailable;
  });

  if (isDismissed || readyOrders.length === 0) return null;

  return (
    <div 
      className="glass-card" 
      style={{
        marginBottom: '1.25rem',
        padding: '0.9rem 1.1rem',
        borderLeft: '4px solid var(--brand-green)',
        background: 'var(--status-success-bg)',
        borderColor: 'var(--status-success-border)',
        boxShadow: 'var(--shadow-md)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        animation: 'slideUp 0.3s ease',
        width: '100%',
        boxSizing: 'border-box'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', width: '100%', minWidth: 0 }}>
        <div style={{
          width: '36px',
          height: '36px',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--bg-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          border: '1px solid var(--status-success-border)',
          flexShrink: 0
        }}>
          <Truck size={18} color="var(--status-success-text)" />
        </div>

        <div style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: '800', color: 'var(--text-primary)', lineHeight: 1.3 }}>
            DISPATCH READY ALERT: {readyOrders.length} Steel Order(s) Verified &amp; Ready for Truck Dispatch!
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.35 }}>
            Materials in stock for:{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {readyOrders.map(o => `${o.id} (${o.customerName})`).join(' • ')}
            </strong>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'nowrap', width: '100%', justifyContent: 'space-between' }}>
        {(isAdmin || canCreateDeliveryOrder) && onOpenDispatchModal ? (
          <button
            onClick={() => {
              onOpenDispatchModal(readyOrders[0]);
            }}
            className="btn btn-success"
            style={{ 
              padding: '0.45rem 0.8rem', 
              fontSize: '0.8rem',
              flex: '1 1 auto'
            }}
          >
            <Truck size={15} />
            <span className="hide-mobile">Dispatch &amp; Generate DO PDF ({readyOrders[0]?.id})</span>
            <span className="show-mobile">Dispatch DO ({readyOrders[0]?.id})</span>
          </button>
        ) : (
          <div style={{
            padding: '0.4rem 0.75rem',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: 'var(--bg-secondary)',
            border: '1px solid var(--status-success-border)',
            color: 'var(--status-success-text)',
            fontSize: '0.76rem',
            fontWeight: '700',
            flex: '1 1 auto'
          }}>
            Ready for Admin Delivery Order (DO) &amp; Dispatch authorization
          </div>
        )}

        <button
          onClick={() => setIsDismissed(true)}
          style={{
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-color)',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            padding: '0.45rem',
            borderRadius: 'var(--radius-md)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            width: '36px',
            height: '36px'
          }}
          title="Dismiss Banner"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
};
