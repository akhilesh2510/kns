import React, { useEffect } from 'react';
import { ShieldAlert, X, AlertTriangle, Lock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export const AccessRestrictedAlert = () => {
  const { accessRestrictedNotice, hideAccessRestricted, currentUser } = useAuth();

  useEffect(() => {
    if (!accessRestrictedNotice) return;
    const timer = setTimeout(() => {
      hideAccessRestricted();
    }, 6000);
    return () => clearTimeout(timer);
  }, [accessRestrictedNotice, hideAccessRestricted]);

  if (!accessRestrictedNotice) return null;

  return (
    <div
      style={{
        position: 'fixed',
        top: '24px',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 999999,
        minWidth: '380px',
        maxWidth: '560px',
        width: '90%',
        animation: 'accessRestrictedDropIn 0.35s cubic-bezier(0.175, 0.885, 0.32, 1.275)'
      }}
    >
      <style>{`
        @keyframes accessRestrictedDropIn {
          0% {
            opacity: 0;
            transform: translate(-50%, -30px) scale(0.92);
          }
          100% {
            opacity: 1;
            transform: translate(-50%, 0) scale(1);
          }
        }
        @keyframes accessRestrictedPulseGlow {
          0%, 100% {
            box-shadow: 0 16px 40px -4px rgba(220, 38, 38, 0.6), 0 0 24px 4px rgba(239, 68, 68, 0.45);
          }
          50% {
            box-shadow: 0 18px 48px -2px rgba(220, 38, 38, 0.75), 0 0 32px 8px rgba(239, 68, 68, 0.6);
          }
        }
        @keyframes accessRestrictedIconBounce {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.12); }
        }
      `}</style>
      
      <div
        style={{
          background: 'linear-gradient(135deg, rgba(220, 38, 38, 0.96) 0%, rgba(153, 27, 27, 0.98) 100%)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: '2px solid #ef4444',
          borderRadius: '16px',
          padding: '1.2rem 1.4rem',
          color: '#ffffff',
          animation: 'accessRestrictedPulseGlow 3s infinite ease-in-out',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                backgroundColor: 'rgba(0, 0, 0, 0.35)',
                border: '1.5px solid rgba(255, 255, 255, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                animation: 'accessRestrictedIconBounce 2s infinite ease-in-out'
              }}
            >
              <ShieldAlert size={28} color="#ffffff" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                <span
                  style={{
                    backgroundColor: 'rgba(0, 0, 0, 0.3)',
                    color: '#fecaca',
                    fontSize: '0.68rem',
                    fontWeight: '900',
                    letterSpacing: '0.08em',
                    textTransform: 'uppercase',
                    padding: '0.15rem 0.5rem',
                    borderRadius: '6px',
                    border: '1px solid rgba(254, 202, 202, 0.3)'
                  }}
                >
                  Authorization Guard
                </span>
                <span style={{ fontSize: '0.72rem', color: '#fca5a5', fontWeight: '600' }}>
                  Role: {currentUser?.role || 'Sales'}
                </span>
              </div>
              <h3
                style={{
                  margin: 0,
                  fontSize: '1.15rem',
                  fontWeight: '800',
                  color: '#ffffff',
                  letterSpacing: '-0.01em',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <span>{accessRestrictedNotice.title || 'Access Restricted'}</span>
              </h3>
            </div>
          </div>

          <button
            onClick={hideAccessRestricted}
            style={{
              background: 'rgba(0, 0, 0, 0.25)',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              borderRadius: '8px',
              color: '#ffffff',
              cursor: 'pointer',
              padding: '0.4rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              transition: 'background-color 0.2s',
              flexShrink: 0
            }}
            title="Dismiss Alert"
          >
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            backgroundColor: 'rgba(0, 0, 0, 0.25)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            borderRadius: '10px',
            padding: '0.75rem 0.9rem',
            fontSize: '0.85rem',
            lineHeight: 1.45,
            color: '#fee2e2'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem', fontWeight: '700', color: '#ffffff' }}>
            <Lock size={14} color="#fca5a5" />
            <span>Access Policy Notice</span>
          </div>
          {accessRestrictedNotice.message || 'This action requires Administrator authorization.'}
        </div>
      </div>
    </div>
  );
};

export const AccessRestrictedBanner = ({ customText }) => {
  return (
    <div
      style={{
        backgroundColor: 'var(--status-danger-bg)',
        border: '1.5px solid var(--status-danger-border)',
        borderRadius: '10px',
        padding: '0.85rem 1rem',
        color: 'var(--status-danger-text)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        fontSize: '0.85rem',
        fontWeight: '600',
        boxShadow: 'var(--shadow-sm)'
      }}
    >
      <ShieldAlert size={20} color="var(--status-danger-text)" style={{ flexShrink: 0 }} />
      <div>
        <div style={{ fontWeight: '800', color: 'var(--status-danger-text)', fontSize: '0.9rem' }}>
          Access Restricted
        </div>
        <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
          {customText || 'You have read-only access for this action. Administrator privileges are required to make changes.'}
        </div>
      </div>
    </div>
  );
};
