import React from 'react';
import { useDb } from '../../context/DbContext';
import { 
  CheckCircle2, 
  AlertCircle,
  X 
} from 'lucide-react';

export const DbToast = () => {
  const { activeToast, setActiveToast } = useDb();

  if (!activeToast) return null;

  const isError = activeToast.type === 'error';
  // Clean, production-ready status: green for success, red for errors/warnings
  const isFailed = isError || activeToast.type === 'warning';

  const themeColors = isFailed
    ? {
        border: 'var(--status-danger-border)',
        solidBorder: '#DC2626',
        badgeBg: 'var(--status-danger-bg)',
        text: 'var(--status-danger-text)',
        gradient: 'linear-gradient(135deg, var(--status-danger-bg), transparent)'
      }
    : {
        border: 'var(--status-success-border)',
        solidBorder: '#16A34A',
        badgeBg: 'var(--status-success-bg)',
        text: 'var(--status-success-text)',
        gradient: 'linear-gradient(135deg, var(--status-success-bg), transparent)'
      };

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '24px',
        right: '24px',
        zIndex: 99999,
        minWidth: '340px',
        maxWidth: '460px',
        backgroundColor: 'var(--bg-secondary)',
        backgroundImage: themeColors.gradient,
        backdropFilter: 'blur(16px)',
        border: `1.5px solid ${themeColors.solidBorder}`,
        borderRadius: '12px',
        boxShadow: 'var(--shadow-lg)',
        padding: '0.9rem 1.1rem',
        animation: 'slideInRight 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.5rem',
      }}
    >
      {/* Header bar: Simple Green (Success) or Red (Error) Badge */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              padding: '3px 9px',
              borderRadius: '6px',
              backgroundColor: themeColors.badgeBg,
              color: themeColors.text,
              fontSize: '0.75rem',
              fontWeight: '800',
              border: `1px solid ${themeColors.border}`,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            {isFailed ? <AlertCircle size={13} color="var(--status-danger-text)" /> : <CheckCircle2 size={13} color="var(--status-success-text)" />}
            {isFailed ? 'Error / Attention' : 'Success'}
          </span>
        </div>

        {/* Close Button */}
        <button
          onClick={() => setActiveToast(null)}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            padding: '2px',
            display: 'flex',
            alignItems: 'center',
            borderRadius: '4px',
            transition: 'color 0.15s ease',
          }}
          title="Dismiss notification"
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
        >
          <X size={16} />
        </button>
      </div>

      {/* Body: Title & Detailed Message */}
      <div>
        <div style={{ fontSize: '0.88rem', fontWeight: '800', color: themeColors.text, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          {isFailed ? <AlertCircle size={15} /> : <CheckCircle2 size={15} />}
          <span>
            {(activeToast.title || '')
              .replace(/\b(PUT|POST|GET|DELETE|PATCH)\b/gi, '')
              .replace(/\b(200 OK|201 CREATED|Successful|Collection)\b/gi, '')
              .trim() || (isFailed ? 'Attention Required' : 'Operation Completed')}
          </span>
        </div>
        <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', marginTop: '0.25rem', lineHeight: '1.45', fontWeight: '500' }}>
          {(activeToast.message || '')
            .replace(/\s*in collection\s*"[^"]*"/gi, '')
            .replace(/\s*into collection\s*"[^"]*"/gi, '')
            .replace(/\s*from collection\s*"[^"]*"/gi, '')
            .replace(/permanently deleted/gi, 'deleted')
            .trim()}
        </div>
      </div>
    </div>
  );
};

export default DbToast;
