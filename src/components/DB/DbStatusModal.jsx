import React, { useState, useEffect } from 'react';
import { Modal } from '../UI/Modal';
import { useDb } from '../../context/DbContext';
import {
  Database,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
  Download,
  Link,
  ShieldCheck,
  Search,
  Filter,
  Code,
  Layers,
  Sparkles,
  Edit3,
  PlusCircle
} from 'lucide-react';

export const DbStatusModal = ({ isOpen, onClose }) => {
  const {
    dbUri,
    dbStatus,
    dbCounts,
    dbLogs,
    saveMongoUri,
    testConnection,
    fetchDbData,
    fetchAuditLogs,
    clearDbLogs,
  } = useDb();

  useEffect(() => {
    if (isOpen && fetchAuditLogs) {
      fetchAuditLogs();
    }
  }, [isOpen, fetchAuditLogs]);

  const [inputUri, setInputUri] = useState(dbUri || '');
  const [activeTab, setActiveTab] = useState('logs'); // 'logs' | 'settings'
  const [logFilter, setLogFilter] = useState('ALL'); // 'ALL' | 'INSERT' | 'UPDATE' | 'DELETE'
  const [entityFilter, setEntityFilter] = useState('ALL');
  const [searchLog, setSearchLog] = useState('');
  const [expandedLogId, setExpandedLogId] = useState(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const handleSaveUri = async (e) => {
    e.preventDefault();
    if (!inputUri.trim()) return;
    await saveMongoUri(inputUri.trim());
  };

  const handleTest = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await testConnection(inputUri.trim());
      setTestResult(res);
    } finally {
      setIsTesting(false);
    }
  };

  // Filter logs
  const filteredLogs = dbLogs.filter((log) => {
    if (logFilter === 'INSERT' && log.operation !== 'INSERT') return false;
    if (logFilter === 'UPDATE' && log.operation !== 'UPDATE') return false;
    if (logFilter === 'DELETE' && log.operation !== 'DELETE') return false;

    if (entityFilter !== 'ALL' && log.entity !== entityFilter) return false;

    if (searchLog.trim()) {
      const term = searchLog.toLowerCase();
      const matchId = (log.identifier || '').toLowerCase().includes(term);
      const matchName = (log.name || '').toLowerCase().includes(term);
      const matchEntity = (log.entity || '').toLowerCase().includes(term);
      const matchMsg = (log.message || '').toLowerCase().includes(term);
      const matchOp = (log.operation || '').toLowerCase().includes(term);
      const matchAction = (log.action || '').toLowerCase().includes(term);
      const matchRemarks = (log.remarks || '').toLowerCase().includes(term);
      const matchRelated = log.relatedIds ? JSON.stringify(log.relatedIds).toLowerCase().includes(term) : false;
      const matchAfterCoil = (
        log.afterValues?.coilNo ||
        log.afterValues?.job?.coilNo ||
        log.afterValues?.sourceCoil?.coilNo ||
        ''
      ).toLowerCase().includes(term);
      return matchId || matchName || matchEntity || matchMsg || matchOp || matchAction || matchRemarks || matchRelated || matchAfterCoil;
    }

    return true;
  });

  const exportLogsJson = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(dbLogs, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `mongodb_activity_logs_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="MongoDB Operations & Live Activity Logs" size="lg">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Top Overview Card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem 1.25rem',
            backgroundColor: 'var(--bg-surface-muted)',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-md, 8px)',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '50%',
                backgroundColor: dbStatus.isConnected
                  ? 'var(--status-success-bg)'
                  : 'var(--status-danger-bg)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: dbStatus.isConnected ? 'var(--status-success-text)' : 'var(--status-danger-text)',
              }}
            >
              <Database size={22} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: '800', margin: 0, color: 'var(--text-primary)' }}>
                  MongoDB Atlas
                </h3>
                {dbStatus.isConnected ? (
                  <span className="badge badge-success" style={{ fontSize: '0.7rem' }}>
                    <CheckCircle2 size={10} style={{ marginRight: '4px' }} />
                    Live Connected: {dbStatus.dbName || 'KSL'}
                  </span>
                ) : (
                  <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>
                    <AlertCircle size={10} style={{ marginRight: '4px' }} />
                    Disconnected
                  </span>
                )}
              </div>
              <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {dbStatus.message || 'Direct HTTP synchronization enabled for all CRUD operations'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              onClick={() => {
                fetchDbData();
                if (fetchAuditLogs) fetchAuditLogs();
              }}
              className="btn btn-outline"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
              title="Refresh MongoDB data counts"
            >
              <RefreshCw size={13} /> Refresh
            </button>
            <div
              style={{
                display: 'flex',
                background: 'var(--bg-surface-elevated)',
                padding: '3px',
                borderRadius: 'var(--radius-sm, 6px)',
                border: '1px solid var(--border-color)',
              }}
            >
              <button
                onClick={() => setActiveTab('logs')}
                className={`btn ${activeTab === 'logs' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
              >
                Activity Logs ({dbLogs.length})
              </button>
              <button
                onClick={() => setActiveTab('settings')}
                className={`btn ${activeTab === 'settings' ? 'btn-primary' : 'btn-ghost'}`}
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.78rem' }}
              >
                Connection Config
              </button>
            </div>
          </div>
        </div>

        {/* Live MongoDB Status & Collection Counts */}
        <div
          style={{
            padding: '0.85rem 1.15rem',
            backgroundColor: 'var(--status-success-bg)',
            border: '1px solid var(--status-success-border)',
            borderRadius: 'var(--radius-md, 8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <Database size={16} color="var(--status-success-text)" />
            <strong style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
              Live Collections:
            </strong>
            <span className="badge badge-success" style={{ fontSize: '0.74rem' }}>
              📦 {dbCounts.products} Products
            </span>
            <span className="badge badge-info" style={{ fontSize: '0.74rem' }}>
              📋 {dbCounts.orders} Orders
            </span>
            <span className="badge badge-primary" style={{ fontSize: '0.74rem' }}>
              📜 {dbCounts.purchaseOrders} Purchase Orders
            </span>
          </div>

          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Single source of truth: <strong>MongoDB Atlas Cluster</strong>
          </div>
        </div>

        {/* TAB 1: MONGODB LINK SETUP */}
        {activeTab === 'settings' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div
              style={{
                padding: '1.25rem',
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md, 8px)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
                <Link size={18} color="var(--accent-primary)" />
                <h4 style={{ fontSize: '0.95rem', fontWeight: '800', margin: 0 }}>
                  MongoDB Connection Link
                </h4>
              </div>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem', lineHeight: 1.4 }}>
                Your MongoDB connection URI. All HTTP operations (POST, PUT, DELETE, GET) write directly to and read directly from this cluster.
              </p>

              <form onSubmit={handleSaveUri} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.75rem',
                      fontWeight: '700',
                      color: 'var(--text-secondary)',
                      marginBottom: '0.35rem',
                    }}
                  >
                    MongoDB Connection String (URI)
                  </label>
                  <input
                    type="text"
                    value={inputUri}
                    onChange={(e) => setInputUri(e.target.value)}
                    placeholder="Enter MongoDB connection URI from Atlas dashboard"
                    className="input-field"
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '0.8rem',
                      width: '100%',
                      padding: '0.65rem 0.85rem',
                    }}
                    required
                  />
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
                    Tip: Target database name <code>/KSL</code> is automatically managed.
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={handleTest}
                      disabled={isTesting}
                      className="btn btn-outline"
                      style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem' }}
                    >
                      {isTesting ? <RefreshCw size={13} className="spin" /> : <ShieldCheck size={13} />}
                      {isTesting ? 'Testing Link...' : 'Test Connection'}
                    </button>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      style={{ padding: '0.45rem 1.1rem', fontSize: '0.8rem' }}
                    >
                      Save URI & Connect
                    </button>
                  </div>

                  {testResult && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}>
                      {testResult.success ? (
                        <span style={{ color: 'var(--status-success-text)', fontWeight: '700' }}>
                          ✅ {testResult.message}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--status-danger-text)', fontWeight: '700' }}>
                          ❌ {testResult.message}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </form>
            </div>
          </div>
        )}

        {/* TAB 2: LIVE ACTIVITY LOGS */}
        {activeTab === 'logs' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {/* Filter and Search Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--bg-secondary)',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid var(--border-color)',
              }}
            >
              {/* Method Filters */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <button
                  onClick={() => setLogFilter('ALL')}
                  className={`btn ${logFilter === 'ALL' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.74rem' }}
                >
                  All ({dbLogs.length})
                </button>
                <button
                  onClick={() => setLogFilter('INSERT')}
                  className={`btn ${logFilter === 'INSERT' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.74rem', color: logFilter === 'INSERT' ? 'var(--btn-primary-text)' : 'var(--status-success-text)' }}
                >
                  Created ({dbLogs.filter((l) => l.operation === 'INSERT').length})
                </button>
                <button
                  onClick={() => setLogFilter('UPDATE')}
                  className={`btn ${logFilter === 'UPDATE' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.74rem', color: logFilter === 'UPDATE' ? 'var(--btn-primary-text)' : 'var(--accent-text)' }}
                >
                  Updated ({dbLogs.filter((l) => l.operation === 'UPDATE').length})
                </button>
                <button
                  onClick={() => setLogFilter('DELETE')}
                  className={`btn ${logFilter === 'DELETE' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.74rem', color: logFilter === 'DELETE' ? 'var(--btn-primary-text)' : 'var(--status-danger-text)' }}
                >
                  Deleted ({dbLogs.filter((l) => l.operation === 'DELETE').length})
                </button>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button
                  onClick={exportLogsJson}
                  className="btn btn-secondary"
                  title="Download Logs as JSON"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.74rem' }}
                >
                  <Download size={13} /> Export JSON
                </button>
                <button
                  onClick={clearDbLogs}
                  className="btn btn-outline"
                  title="Clear Log History"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.74rem', color: 'var(--status-danger-text)' }}
                >
                  <Trash2 size={13} /> Clear
                </button>
              </div>
            </div>

            {/* Entity Filter & Search Input */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem' }}>
              <select
                value={entityFilter}
                onChange={(e) => setEntityFilter(e.target.value)}
                className="input-field"
                style={{ fontSize: '0.78rem', padding: '0.4rem 0.6rem' }}
              >
                <option value="ALL">All Entities (Products, Orders, POs...)</option>
                <option value="Product">Products (Coils, Sheets, Slit Coils)</option>
                <option value="Order">Sales Orders</option>
                <option value="PurchaseOrder">Purchase Orders</option>
                <option value="Customer">Customers</option>
                <option value="ProductionLog">Production Logs</option>
              </select>

              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Search logs by SKU, PO#, Customer, or keyword..."
                  value={searchLog}
                  onChange={(e) => setSearchLog(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', fontSize: '0.78rem', padding: '0.4rem 0.6rem 0.4rem 2rem' }}
                />
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: '0.65rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
              </div>
            </div>

            {/* Logs List Container */}
            <div
              style={{
                backgroundColor: 'var(--bg-secondary)',
                border: '1px solid var(--border-color)',
                borderRadius: 'var(--radius-md, 8px)',
                maxHeight: '440px',
                overflowY: 'auto',
              }}
            >
              {filteredLogs.length === 0 ? (
                <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <Database size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.4 }} />
                  <p style={{ margin: 0, fontSize: '0.85rem' }}>
                    No database activity logs found matching the filter.
                  </p>
                </div>
              ) : (
                filteredLogs.map((log) => {
                  const isExpanded = expandedLogId === log.id;
                  const dateFormatted = new Date(log.timestamp).toLocaleString('en-IN', {
                    timeZone: 'Asia/Kolkata',
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  const isIns = log.operation === 'INSERT';
                  const isUpd = log.operation === 'UPDATE';
                  const isDel = log.operation === 'DELETE';

                  const opBadgeStyle = isIns
                    ? { bg: 'var(--status-success-bg)', text: 'var(--status-success-text)', border: 'var(--status-success-border)' }
                    : isUpd
                    ? { bg: 'var(--status-info-bg)', text: 'var(--status-info-text)', border: 'var(--status-info-border)' }
                    : { bg: 'var(--status-danger-bg)', text: 'var(--status-danger-text)', border: 'var(--status-danger-border)' };

                  return (
                    <div
                      key={log.id}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        padding: '0.75rem 1rem',
                        backgroundColor: isExpanded ? 'var(--bg-surface-muted)' : 'transparent',
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          cursor: 'pointer',
                          flexWrap: 'wrap',
                          gap: '0.5rem',
                        }}
                        onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                      >
                        {/* Left: Operation & Entity */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: '900',
                              fontFamily: 'monospace',
                              padding: '0.15rem 0.45rem',
                              borderRadius: '4px',
                              backgroundColor: opBadgeStyle.bg,
                              color: opBadgeStyle.text,
                              border: `1px solid ${opBadgeStyle.border}`,
                            }}
                          >
                            {log.action || (isIns ? 'CREATED' : isUpd ? 'UPDATED' : isDel ? 'DELETED' : log.operation)}
                          </span>

                          {log.performedBy?.role && (
                            <span
                              style={{
                                fontSize: '0.68rem',
                                fontWeight: '700',
                                color: 'var(--accent-text)',
                                padding: '0.12rem 0.4rem',
                                borderRadius: '4px',
                                backgroundColor: 'var(--bg-subtle)',
                              }}
                            >
                              {log.performedBy.name || log.performedBy.role} ({log.performedBy.role})
                            </span>
                          )}

                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: '800',
                              color: 'var(--text-secondary)',
                              padding: '0.15rem 0.4rem',
                              borderRadius: '4px',
                              backgroundColor: 'var(--bg-surface-elevated)',
                            }}
                          >
                            {log.entity}
                          </span>

                          <span style={{ fontSize: '0.82rem', fontWeight: '800', color: 'var(--text-primary)' }}>
                            {log.identifier}
                          </span>
                        </div>

                        {/* Right: Collection & Timestamp */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                            Coll: <code>{log.collection}</code>
                          </span>
                          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                            {dateFormatted}
                          </span>
                          <Code size={13} color="var(--accent-primary)" style={{ opacity: isExpanded ? 1 : 0.6 }} />
                        </div>
                      </div>

                      {/* Summary Message */}
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                        {log.message || `${log.operation} executed on ${log.entity} (${log.identifier})`}
                      </div>

                      {/* Expandable JSON Payload Drawer */}
                      {isExpanded && (
                        <div
                          style={{
                            marginTop: '0.65rem',
                            padding: '0.75rem',
                            backgroundColor: 'var(--bg-input)',
                            borderRadius: 'var(--radius-sm, 6px)',
                            border: '1px solid var(--border-color)',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '700' }}>
                              Persisted Before / After Audit Snapshot:
                            </span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              ISO: {log.timestamp}
                            </span>
                          </div>
                          {log.remarks && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                              <strong>Remarks:</strong> {log.remarks}
                            </div>
                          )}
                          <pre
                            style={{
                              fontSize: '0.72rem',
                              color: 'var(--status-success-text)',
                              margin: 0,
                              maxHeight: '220px',
                              overflowY: 'auto',
                              fontFamily: 'monospace',
                              lineHeight: 1.35,
                            }}
                          >
                            {JSON.stringify(
                              log.beforeValues !== undefined || log.afterValues !== undefined
                                ? { before: log.beforeValues ?? null, after: log.afterValues ?? null, relatedIds: log.relatedIds || {} }
                                : (log.payload || {}),
                              null,
                              2
                            )}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};

export default DbStatusModal;
