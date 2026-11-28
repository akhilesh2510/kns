import React from 'react';
import { ShieldAlert, Compass } from 'lucide-react';

export const PageNotFoundView = ({ onGoHome }) => {
  return (
    <div
      className="glass-card"
      style={{
        padding: '3.5rem 1.5rem',
        textAlign: 'center',
        maxWidth: '540px',
        margin: '2rem auto',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '1rem',
      }}
    >
      <div
        style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          backgroundColor: 'var(--status-danger-bg)',
          border: '1px solid var(--status-danger-border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ShieldAlert size={36} color="var(--status-danger-text)" />
      </div>
      <div>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 0.4rem' }}>
          Page Not Found (404)
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0, lineHeight: 1.5 }}>
          The requested page is not available or is restricted in this environment.
        </p>
      </div>
      {onGoHome && (
        <button
          type="button"
          className="btn btn-primary"
          onClick={onGoHome}
          style={{ marginTop: '0.5rem', padding: '0.55rem 1.4rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <Compass size={16} />
          <span>Return to Dashboard</span>
        </button>
      )}
    </div>
  );
};

export default PageNotFoundView;
