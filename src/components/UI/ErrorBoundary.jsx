import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { logger, generateRequestId } from '../../utils/logger';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorId: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error, errorId: generateRequestId() };
  }

  componentDidCatch(error, errorInfo) {
    logger.fatal('react', 'error_boundary', error?.message || 'React component rendering error', {
      requestId: this.state.errorId,
      error,
      metadata: {
        componentName: this.props.title || 'UnknownModule',
        componentStack: errorInfo?.componentStack?.slice(0, 1200),
        route: typeof window !== 'undefined' ? window.location.pathname : '',
      },
    });
  }

  handleReload = () => {
    this.setState({ hasError: false, error: null });
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          padding: '3rem 2rem',
          textAlign: 'center',
          backgroundColor: 'var(--bg-secondary)',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--status-danger-border)',
          margin: '2rem auto',
          maxWidth: '600px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '1rem'
        }}>
          <div style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            backgroundColor: 'var(--status-danger-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <AlertTriangle size={32} color="var(--status-danger-text)" />
          </div>
          <h3 style={{ fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-primary)', margin: 0 }}>
            {this.props.title || 'Component Encountered an Issue'}
          </h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
            {this.state.error?.message || 'An unexpected error occurred while rendering this module.'}
          </p>
          <button
            onClick={this.handleReload}
            className="btn btn-primary"
            style={{ marginTop: '0.5rem', gap: '0.5rem' }}
          >
            <RefreshCw size={16} />
            <span>Reload Portal</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
