import React, { createContext, useContext, useState, useRef, useEffect } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, ShieldAlert } from 'lucide-react';

const DialogContext = createContext(null);

export const DialogProvider = ({ children }) => {
  const [dialogState, setDialogState] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const resolveRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (dialogState?.type === 'prompt') {
      const timer = setTimeout(() => {
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.select();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [dialogState]);

  // Handle ESC key to dismiss dialog safely
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && dialogState) {
        handleCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [dialogState]);

  const confirm = ({
    title = 'Confirm Action',
    message = 'Are you sure you want to proceed?',
    details = null,
    itemsSummary = null,
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    variant = 'primary', // 'primary' | 'success' | 'danger' | 'warning'
  } = {}) => {
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      setDialogState({
        type: 'confirm',
        title,
        message,
        details,
        itemsSummary,
        confirmText,
        cancelText,
        variant,
      });
    });
  };

  const prompt = ({
    title = 'Input Required',
    message = 'Please provide details below:',
    details = null,
    itemsSummary = null,
    defaultValue = '',
    placeholder = 'Type here...',
    confirmText = 'Submit',
    cancelText = 'Cancel',
    variant = 'primary',
  } = {}) => {
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      setInputValue(defaultValue);
      setDialogState({
        type: 'prompt',
        title,
        message,
        details,
        itemsSummary,
        placeholder,
        confirmText,
        cancelText,
        variant,
      });
    });
  };

  const alert = ({
    title = 'Notice',
    message = '',
    details = null,
    confirmText = 'OK',
    variant = 'info',
  } = {}) => {
    return new Promise((resolve) => {
      resolveRef.current = resolve;
      setDialogState({
        type: 'alert',
        title,
        message,
        details,
        confirmText,
        variant,
      });
    });
  };

  const handleConfirm = () => {
    const res = resolveRef.current;
    const type = dialogState?.type;
    const val = inputValue;
    setDialogState(null);
    setInputValue('');
    if (res) {
      if (type === 'prompt') {
        res(val);
      } else {
        res(true);
      }
    }
  };

  const handleCancel = () => {
    const res = resolveRef.current;
    const type = dialogState?.type;
    setDialogState(null);
    setInputValue('');
    if (res) {
      if (type === 'prompt') {
        res(null);
      } else {
        res(false);
      }
    }
  };

  const getVariantStyles = (variant) => {
    switch (variant) {
      case 'success':
        return {
          border: '1.5px solid var(--brand-green)',
          iconBg: 'var(--status-success-bg)',
          icon: <CheckCircle2 size={24} color="var(--status-success-text)" />,
          btnBg: 'var(--brand-green)',
          btnBorder: 'var(--brand-green)',
          btnColor: '#ffffff',
          btnShadow: '0 4px 14px var(--brand-green-glow)',
          glow: 'var(--brand-green-glow)',
        };
      case 'danger':
        return {
          border: '1.5px solid var(--status-danger-border)',
          iconBg: 'var(--status-danger-bg)',
          icon: <AlertTriangle size={24} color="var(--status-danger-text)" />,
          btnBg: '#DC2626',
          btnBorder: '#DC2626',
          btnColor: '#ffffff',
          btnShadow: '0 4px 14px rgba(220, 38, 38, 0.35)',
          glow: 'rgba(220, 38, 38, 0.14)',
        };
      case 'warning':
        return {
          border: '1.5px solid var(--cta-primary)',
          iconBg: 'var(--cta-bg)',
          icon: <AlertTriangle size={24} color="var(--cta-text)" />,
          btnBg: 'var(--cta-primary)',
          btnBorder: 'var(--cta-primary)',
          btnColor: 'var(--btn-primary-text)',
          btnShadow: '0 4px 14px var(--cta-glow)',
          glow: 'var(--cta-glow)',
        };
      case 'info':
      default:
        return {
          border: '1.5px solid var(--accent-border)',
          iconBg: 'var(--bg-subtle)',
          icon: <Info size={24} color="var(--accent-text)" />,
          btnBg: 'var(--accent-primary)',
          btnBorder: 'var(--accent-primary)',
          btnColor: 'var(--btn-primary-text)',
          btnShadow: '0 4px 14px var(--accent-glow)',
          glow: 'var(--accent-glow)',
        };
    }
  };

  const vStyles = dialogState ? getVariantStyles(dialogState.variant) : null;

  return (
    <DialogContext.Provider value={{ confirm, prompt, alert }}>
      {children}

      {dialogState && vStyles && (
        <div
          className="modal-overlay"
          style={{
            zIndex: 999999,
            backgroundColor: 'var(--bg-overlay)',
            backdropFilter: 'blur(12px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
            animation: 'fadeIn 0.18s ease-out',
          }}
          onClick={handleCancel}
        >
          <div
            className="glass-card"
            style={{
              width: '100%',
              maxWidth: '520px',
              maxHeight: '92vh',
              overflowY: 'auto',
              backgroundColor: 'var(--bg-secondary)',
              border: vStyles.border,
              boxShadow: `var(--shadow-lg), 0 0 25px ${vStyles.glow}`,
              borderRadius: 'var(--radius-lg, 14px)',
              display: 'flex',
              flexDirection: 'column',
              animation: 'slideUp 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                <div
                  style={{
                    width: '42px',
                    height: '42px',
                    borderRadius: '10px',
                    backgroundColor: vStyles.iconBg,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {vStyles.icon}
                </div>
                <div>
                  <h3
                    style={{
                      fontSize: '1.12rem',
                      fontWeight: '800',
                      color: 'var(--text-primary, #ffffff)',
                      margin: 0,
                    }}
                  >
                    {dialogState.title}
                  </h3>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCancel}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted, #9ca3af)',
                  cursor: 'pointer',
                  padding: '4px',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  transition: 'color 0.15s ease',
                }}
                title="Close dialog"
                onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
                onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-muted)')}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '1.4rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div
                style={{
                  fontSize: '0.92rem',
                  color: 'var(--text-secondary)',
                  lineHeight: '1.55',
                  whiteSpace: 'pre-line',
                }}
              >
                {dialogState.message}
              </div>

              {/* Structured Order / Plan Details Card */}
              {dialogState.details && Array.isArray(dialogState.details) && dialogState.details.length > 0 && (
                <div
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-md, 8px)',
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--bg-subtle-border)',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '0.65rem 1rem',
                    fontSize: '0.82rem',
                  }}
                >
                  {dialogState.details.map((item, idx) => (
                    <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          color: 'var(--text-muted)',
                          textTransform: 'uppercase',
                          fontWeight: '700',
                          letterSpacing: '0.5px',
                        }}
                      >
                        {item.label}
                      </span>
                      <span
                        style={{
                          fontSize: '0.88rem',
                          fontWeight: item.bold !== false ? '800' : 'normal',
                          color: item.color || (item.highlight ? 'var(--accent-text)' : 'var(--text-primary)'),
                          wordBreak: 'break-word',
                        }}
                      >
                        {item.value || 'N/A'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Ordered Line Items / Specifications Breakdown */}
              {dialogState.itemsSummary && Array.isArray(dialogState.itemsSummary) && dialogState.itemsSummary.length > 0 && (
                <div
                  style={{
                    padding: '0.75rem 0.95rem',
                    borderRadius: 'var(--radius-md, 8px)',
                    backgroundColor: 'var(--bg-surface-muted)',
                    border: '1px solid var(--border-color)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                    fontSize: '0.8rem',
                  }}
                >
                  <div style={{ fontWeight: '800', color: 'var(--accent-text)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                    Specification Breakdown ({dialogState.itemsSummary.length} Item{dialogState.itemsSummary.length > 1 ? 's' : ''}):
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', maxHeight: '140px', overflowY: 'auto' }}>
                    {dialogState.itemsSummary.map((it, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '0.2rem 0',
                          borderBottom: i < dialogState.itemsSummary.length - 1 ? '1px dashed var(--border-color)' : 'none',
                        }}
                      >
                        <span style={{ color: 'var(--text-secondary)', fontWeight: '600' }}>
                          • {it.spec}
                        </span>
                        <strong style={{ color: 'var(--cta-text)', fontFamily: 'monospace', fontSize: '0.82rem' }}>
                          {it.quantity}
                        </strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Custom React element for details */}
              {dialogState.details && !Array.isArray(dialogState.details) && React.isValidElement(dialogState.details) && (
                <div>{dialogState.details}</div>
              )}

              {dialogState.type === 'prompt' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleConfirm();
                  }}
                  style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem' }}
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder={dialogState.placeholder}
                    className="input-field"
                    style={{
                      width: '100%',
                      padding: '0.65rem 0.9rem',
                      fontSize: '0.9rem',
                      backgroundColor: 'var(--bg-input)',
                      borderColor: 'var(--border-color)',
                      borderRadius: 'var(--radius-md, 8px)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </form>
              )}
            </div>

            {/* Footer Actions */}
            <div
              style={{
                padding: '1rem 1.5rem',
                borderTop: '1px solid var(--border-color)',
                backgroundColor: 'var(--bg-modal-footer)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'flex-end',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              {dialogState.type !== 'alert' && (
                <button
                  type="button"
                  onClick={handleCancel}
                  className="btn btn-outline"
                  style={{ padding: '0.55rem 1.15rem', fontSize: '0.85rem' }}
                >
                  {dialogState.cancelText || 'Cancel'}
                </button>
              )}

              <button
                type="button"
                onClick={handleConfirm}
                className="btn"
                style={{
                  padding: '0.55rem 1.35rem',
                  fontSize: '0.85rem',
                  fontWeight: '800',
                  backgroundColor: vStyles.btnBg,
                  color: vStyles.btnColor,
                  border: `1px solid ${vStyles.btnBorder}`,
                  boxShadow: vStyles.btnShadow,
                  cursor: 'pointer',
                  borderRadius: 'var(--radius-md, 8px)',
                  transition: 'transform 0.15s ease, filter 0.15s ease',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.filter = 'brightness(1.1)')}
                onMouseLeave={(e) => (e.currentTarget.style.filter = 'brightness(1.0)')}
              >
                {dialogState.confirmText || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
};

export const useDialog = () => {
  const context = useContext(DialogContext);
  if (!context) {
    throw new Error('useDialog must be used within a DialogProvider');
  }
  return context;
};
