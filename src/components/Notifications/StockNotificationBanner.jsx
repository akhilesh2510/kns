import React, { useState } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useAuth } from '../../context/AuthContext';
import { AlertTriangle, X, Truck, ArrowRight, ChevronDown, ChevronUp, Bell } from 'lucide-react';

export const StockNotificationBanner = ({ onOpenReceiveModal, onFilterLowStock }) => {
  const { metrics } = useInventory();
  const { canReceiveStock } = useAuth();
  const [isDismissed, setIsDismissed] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  if (isDismissed || metrics.nearingFinishCount === 0) return null;

  const outOfStockCount = metrics.outOfStockCount;
  const lowStockCount = metrics.lowStockCount;

  return (
    <div 
      className="glass-card" 
      style={{
        marginBottom: '1.5rem',
        padding: '0.9rem 1.25rem',
        borderLeft: '4px solid var(--status-danger-text)',
        background: 'var(--status-danger-bg)',
        borderColor: 'var(--status-danger-border)',
        boxShadow: 'var(--shadow-md)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        animation: 'slideUp 0.3s ease'
      }}
    >
      {/* Top Main Row */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', width: '100%', minWidth: 0 }}>
        {/* Animated Pulsing Icon */}
        <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: 'var(--radius-md)',
            backgroundColor: 'var(--bg-secondary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--status-danger-border)'
          }}>
            <Bell size={18} color="var(--status-danger-text)" />
          </div>
          <span style={{
            position: 'absolute',
            top: '-2px',
            right: '-2px',
            width: '9px',
            height: '9px',
            borderRadius: '50%',
            backgroundColor: 'var(--status-danger-text)',
            boxShadow: '0 0 8px var(--status-danger-text)'
          }} />
        </div>

        <div style={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.88rem', fontWeight: '800', color: 'var(--text-primary)', letterSpacing: '-0.01em', lineHeight: 1.3 }}>
              FACTORY REORDER ALERT: {metrics.nearingFinishCount} Steel Materials Below 5 MT Threshold
            </span>
            {outOfStockCount > 0 && (
              <span className="badge badge-danger" style={{ fontSize: '0.65rem' }}>
                {outOfStockCount} OUT OF STOCK
              </span>
            )}
          </div>

          <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', marginTop: '0.2rem', lineHeight: 1.35 }}>
            Materials fall below the 5 MT minimum requirement size. Stock replenishment required to prevent plant dispatch delays.
          </div>
        </div>
      </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem', width: '100%', marginTop: '0.25rem' }}>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="btn btn-outline"
            style={{ padding: '0.4rem 0.7rem', fontSize: '0.78rem' }}
          >
            <span>{isExpanded ? 'Hide Details' : 'View Item List'}</span>
            {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {canReceiveStock && onOpenReceiveModal && (
            <button
              onClick={onOpenReceiveModal}
              className="btn btn-success"
              style={{ 
                padding: '0.45rem 0.9rem', 
                fontSize: '0.8rem'
              }}
            >
              <Truck size={15} />
              <span>Receive Shipment</span>
            </button>
          )}

          <button
            onClick={() => setIsDismissed(true)}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '0.3rem',
              borderRadius: 'var(--radius-sm)'
            }}
            title="Dismiss Alert"
          >
            <X size={18} />
          </button>
        </div>

      {/* Expanded Critical Items Chips Grid */}
      {isExpanded && (
        <div 
          style={{
            borderTop: '1px solid var(--status-danger-border)',
            paddingTop: '0.75rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.6rem'
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: '700', textTransform: 'uppercase', color: 'var(--text-muted)' }}>
            Materials Requiring Immediate Reorder:
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {metrics.nearingFinishItems.map(item => (
              <div 
                key={item.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.35rem 0.75rem',
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--bg-secondary)',
                  border: item.quantity === 0 ? '1px solid var(--status-danger-border)' : '1px solid var(--status-warning-border)',
                  fontSize: '0.78rem'
                }}
              >
                <span style={{ fontWeight: '700', color: 'var(--text-primary)' }}>{item.name}</span>
                <span style={{ 
                  fontWeight: '800', 
                  color: item.quantity === 0 ? 'var(--status-danger-text)' : 'var(--status-warning-text)',
                  backgroundColor: item.quantity === 0 ? 'var(--status-danger-bg)' : 'var(--status-warning-bg)',
                  padding: '0.1rem 0.4rem',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.72rem'
                }}>
                  {item.quantity === 0 ? '0 MT (Out)' : `${item.quantity} MT left`}
                </span>
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>(Min: {item.minThreshold} MT)</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
