import React, { useState } from 'react';
import { AlertTriangle, History, Lock } from 'lucide-react';
import { formatDate } from '../../utils/formatters';

export const RejectedBanner = ({
  rejectedOrder,
  resubmitNotes = '',
  onChangeNotes,
}) => {
  const [showHistory, setShowHistory] = useState(false);

  if (!rejectedOrder) return null;

  const history = Array.isArray(rejectedOrder.revisionHistory)
    ? rejectedOrder.revisionHistory
    : [];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.75rem',
        marginBottom: '1rem',
      }}
    >
      {/* Prominent Admin Rejection Remarks */}
      <div
        style={{
          padding: '0.9rem 1rem',
          borderRadius: 'var(--radius-md)',
          backgroundColor: 'var(--status-danger-bg)',
          border: '1px solid var(--status-danger-border)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              fontSize: '0.82rem',
              fontWeight: 800,
              color: 'var(--status-danger-text)',
            }}
          >
            <AlertTriangle size={16} />
            REJECTED BY ADMIN — CORRECTION REQUIRED (Rev #{rejectedOrder.revisionNumber || 1})
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
              fontSize: '0.74rem',
              fontFamily: 'monospace',
              color: 'var(--text-secondary)',
            }}
          >
            <Lock size={12} />
            Original ID: {rejectedOrder.referenceId}
          </span>
        </div>

        <div
          style={{
            fontSize: '0.88rem',
            fontWeight: 700,
            color: 'var(--text-primary)',
            padding: '0.5rem 0.65rem',
            borderRadius: '6px',
            backgroundColor: 'rgba(0,0,0,0.18)',
          }}
        >
          “{rejectedOrder.rejectionRemarks || 'Rejected by Admin'}”
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.5rem',
            fontSize: '0.74rem',
            color: 'var(--text-secondary)',
          }}
        >
          <span>
            Rejected by: <strong>{rejectedOrder.rejectedBy?.name || 'Admin'}</strong> •{' '}
            {rejectedOrder.rejectedAt ? formatDate(rejectedOrder.rejectedAt) : 'Recently'}
          </span>

          {history.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowHistory((v) => !v)}
              style={{ padding: '0.2rem 0.55rem', fontSize: '0.72rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
            >
              <History size={12} />
              {showHistory ? 'Hide' : 'View'} Audit History ({history.length})
            </button>
          )}
        </div>

        {showHistory && history.length > 0 && (
          <div
            style={{
              marginTop: '0.35rem',
              padding: '0.55rem',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-primary)',
              border: '1px solid var(--border-color)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.35rem',
              fontSize: '0.74rem',
            }}
          >
            {history.map((h, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', borderBottom: i < history.length - 1 ? '1px solid var(--border-color)' : 'none', paddingBottom: '0.25rem' }}>
                <div>
                  <strong>Rev #{h.revisionNumber || i + 1}</strong> — {h.decision || 'Rejected'}:{' '}
                  <span>{h.rejectionRemarks || 'No remarks'}</span>
                </div>
                <span style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                  {h.rejectedAt ? formatDate(h.rejectedAt) : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Optional Resubmission Notes */}
      {typeof onChangeNotes === 'function' && (
        <div className="input-group" style={{ marginBottom: 0 }}>
          <label className="input-label" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
            Correction / Resubmission Notes for Admin (Optional)
          </label>
          <input
            type="text"
            className="input-field"
            value={resubmitNotes}
            onChange={(e) => onChangeNotes(e.target.value)}
            placeholder="Briefly describe what you corrected for Admin review..."
          />
        </div>
      )}
    </div>
  );
};

export default RejectedBanner;
