import React, { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Eye,
  Filter,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Terminal,
  X,
  XCircle,
  Clock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { apiUrl, getAuthHeaders, safeFetchJson } from '../../utils/api';
import { useAuth } from '../../context/AuthContext';
import { useDb } from '../../context/DbContext';

const LEVEL_STYLES = {
  DEBUG: { bg: 'rgba(100, 116, 139, 0.15)', color: '#94a3b8', border: 'rgba(148, 163, 184, 0.3)' },
  INFO: { bg: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: 'rgba(59, 130, 246, 0.3)' },
  WARN: { bg: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: 'rgba(245, 158, 11, 0.35)' },
  ERROR: { bg: 'rgba(239, 68, 68, 0.15)', color: '#f87171', border: 'rgba(239, 68, 68, 0.35)' },
  FATAL: { bg: 'rgba(185, 28, 28, 0.25)', color: '#fca5a5', border: 'rgba(239, 68, 68, 0.6)' },
};

const QUICK_FILTERS = [
  { id: '', label: 'All Logs' },
  { id: 'errors', label: 'Errors Only' },
  { id: 'critical', label: 'Critical Errors' },
  { id: 'failed_api', label: 'Failed API Requests' },
  { id: 'auth', label: 'Authentication Issues' },
  { id: 'database', label: 'Database Issues' },
  { id: 'approvals', label: 'Approval / Rejection Failures' },
];

export const SystemLogsView = () => {
  const { isAdmin } = useAuth();
  const { showToast } = useDb();

  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState(null);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Filters & Pagination
  const [level, setLevel] = useState('');
  const [component, setComponent] = useState('');
  const [environment, setEnvironment] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [quickFilter, setQuickFilter] = useState('');
  const [requestIdSearch, setRequestIdSearch] = useState('');
  const [searchText, setSearchText] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, totalPages: 1 });

  // Detailed Log Viewer
  const [selectedLog, setSelectedLog] = useState(null);
  const [correlatedLogs, setCorrelatedLogs] = useState([]);
  const [loadingCorrelated, setLoadingCorrelated] = useState(false);

  const fetchAll = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setErrorMsg('');

    try {
      const query = new URLSearchParams();
      if (level) query.set('level', level);
      if (component) query.set('component', component);
      if (environment) query.set('environment', environment);
      if (moduleFilter.trim()) query.set('module', moduleFilter.trim());
      if (quickFilter) query.set('quickFilter', quickFilter);
      if (requestIdSearch.trim()) query.set('requestId', requestIdSearch.trim());
      if (searchText.trim()) query.set('search', searchText.trim());
      if (startDate) query.set('startDate', startDate);
      if (endDate) query.set('endDate', endDate);
      query.set('sortOrder', sortOrder);
      query.set('page', String(page));
      query.set('limit', '25');

      const statsQuery = environment ? `?environment=${encodeURIComponent(environment)}` : '';

      const [logsRes, statsRes, healthRes] = await Promise.allSettled([
        safeFetchJson(apiUrl(`/api/logs?${query.toString()}`), { headers: getAuthHeaders() }),
        safeFetchJson(apiUrl(`/api/logs/stats${statsQuery}`), { headers: getAuthHeaders() }),
        safeFetchJson(apiUrl('/api/health'), { headers: getAuthHeaders() }),
      ]);

      if (logsRes.status === 'fulfilled' && logsRes.value.data?.success) {
        setLogs(logsRes.value.data.logs || []);
        setPagination(
          logsRes.value.data.pagination || { page: 1, limit: 25, total: 0, totalPages: 1 }
        );
      } else if (logsRes.status === 'fulfilled') {
        setErrorMsg(logsRes.value.data?.message || 'Failed to load logs');
      } else {
        setErrorMsg(logsRes.reason?.message || 'Failed to reach logs API');
      }

      if (statsRes.status === 'fulfilled' && statsRes.value.data?.success) {
        setStats(statsRes.value.data.stats);
      }

      if (healthRes.status === 'fulfilled') {
        setHealth(healthRes.value.data);
      } else {
        setHealth({ status: 'UNREACHABLE', database: { status: 'UNKNOWN' } });
      }
    } catch (err) {
      setErrorMsg(err.message || 'Error loading monitoring data');
    } finally {
      setLoading(false);
    }
  }, [
    isAdmin,
    level,
    component,
    environment,
    moduleFilter,
    quickFilter,
    requestIdSearch,
    searchText,
    startDate,
    endDate,
    sortOrder,
    page,
  ]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = setInterval(fetchAll, 10000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchAll]);

  const handleOpenDetail = async (log) => {
    setSelectedLog(log);
    setCorrelatedLogs([]);
    if (!log?.requestId) return;

    setLoadingCorrelated(true);
    try {
      const { data } = await safeFetchJson(
        apiUrl(`/api/logs/by-request?requestId=${encodeURIComponent(log.requestId)}`),
        { headers: getAuthHeaders() }
      );
      if (data?.success) {
        setCorrelatedLogs(data.logs || []);
      }
    } catch {
      // Ignore correlation fetch failure
    } finally {
      setLoadingCorrelated(false);
    }
  };

  const handleCopy = (text, label = 'Copied') => {
    if (!text) return;
    navigator.clipboard?.writeText(String(text));
    showToast?.({ type: 'success', title: label, message: `${label} to clipboard.` });
  };

  const handleClearFilters = () => {
    setLevel('');
    setComponent('');
    setEnvironment('');
    setModuleFilter('');
    setQuickFilter('');
    setRequestIdSearch('');
    setSearchText('');
    setStartDate('');
    setEndDate('');
    setSortOrder('desc');
    setPage(1);
  };

  const handleExportCsv = () => {
    if (!logs.length) return;
    const headers = [
      'Timestamp',
      'Environment',
      'Level',
      'Component',
      'Module',
      'Operation',
      'Message',
      'RequestId',
      'HttpMethod',
      'Endpoint',
      'StatusCode',
      'DurationMs',
    ];
    const escapeCell = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const rows = logs.map((l) =>
      [
        l.timestamp,
        l.environment,
        l.level,
        l.component,
        l.module,
        l.operation,
        l.message,
        l.requestId || '',
        l.httpMethod || '',
        l.endpoint || '',
        l.statusCode ?? '',
        l.durationMs ?? '',
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kns-system-logs-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isAdmin) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center' }}>
        <ShieldAlert size={40} color="var(--status-danger-text)" style={{ margin: '0 auto 1rem' }} />
        <h2 style={{ margin: '0 0 0.5rem', color: 'var(--text-primary)' }}>Access Restricted</h2>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          System Logs & Monitoring is restricted to authorized Admin users only.
        </p>
      </div>
    );
  }

  const backendUp = health?.status === 'OK' || health?.status === 'UNHEALTHY';
  const mongoConnected = health?.database?.status === 'CONNECTED';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Terminal size={22} color="var(--cta-primary)" />
            System Logs &amp; Monitoring
          </h1>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
            Centralized production &amp; development diagnostics with end-to-end Request ID correlation
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <button
            className={`btn ${autoRefresh ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setAutoRefresh((v) => !v)}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
          >
            <Clock size={14} />
            {autoRefresh ? 'Auto-Refresh: ON (10s)' : 'Auto-Refresh: OFF'}
          </button>
          <button
            className="btn btn-secondary"
            onClick={handleExportCsv}
            disabled={!logs.length}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
          >
            <Download size={14} />
            Export CSV
          </button>
          <button
            className="btn btn-primary"
            onClick={fetchAll}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem' }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      {/* A. Overview Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '0.85rem',
        }}
      >
        <div className="card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>TOTAL EVENTS</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.25rem' }}>
            {stats?.totalEvents ?? '—'}
          </div>
        </div>
        <div className="card" style={{ padding: '1rem', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <div style={{ fontSize: '0.75rem', color: '#f87171', fontWeight: 600 }}>TOTAL ERRORS</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#f87171', marginTop: '0.25rem' }}>
            {stats?.totalErrors ?? '—'}
          </div>
        </div>
        <div className="card" style={{ padding: '1rem', borderColor: 'rgba(245, 158, 11, 0.3)' }}>
          <div style={{ fontSize: '0.75rem', color: '#fbbf24', fontWeight: 600 }}>WARNINGS</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#fbbf24', marginTop: '0.25rem' }}>
            {stats?.totalWarnings ?? '—'}
          </div>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>FAILED API CALLS</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#fb923c', marginTop: '0.25rem' }}>
            {stats?.failedApiRequests ?? '—'}
          </div>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Server size={13} /> BACKEND
          </div>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, marginTop: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem', color: backendUp ? '#4ade80' : '#f87171' }}>
            {backendUp ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
            {health?.status || 'UNKNOWN'}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            Env: {health?.environment || 'unknown'}
          </div>
        </div>
        <div className="card" style={{ padding: '1rem' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <Database size={13} /> MONGODB ATLAS
          </div>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, marginTop: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem', color: mongoConnected ? '#4ade80' : '#f87171' }}>
            {mongoConnected ? <CheckCircle2 size={16} /> : <XCircle size={16} />}
            {health?.database?.status || 'UNKNOWN'}
          </div>
          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
            {health?.database?.pingMs != null ? `Ping: ${health.database.pingMs}ms` : 'No ping'}
          </div>
        </div>
      </div>

      {/* Quick Filters */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', alignItems: 'center' }}>
        <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.3rem', marginRight: '0.25rem' }}>
          <Filter size={13} /> Quick Filters:
        </span>
        {QUICK_FILTERS.map((qf) => (
          <button
            key={qf.id || 'all'}
            className={`btn ${quickFilter === qf.id ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => {
              setQuickFilter(qf.id);
              setPage(1);
            }}
            style={{ padding: '0.32rem 0.7rem', fontSize: '0.76rem' }}
          >
            {qf.label}
          </button>
        ))}
      </div>

      {/* Detailed Filters */}
      <div className="card" style={{ padding: '1rem' }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '0.65rem',
          }}
        >
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
            <input
              type="text"
              className="form-input"
              placeholder="Search message, endpoint..."
              value={searchText}
              onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
              style={{ paddingLeft: '2rem', fontSize: '0.8rem' }}
            />
          </div>

          <input
            type="text"
            className="form-input"
            placeholder="Filter by Request ID..."
            value={requestIdSearch}
            onChange={(e) => { setRequestIdSearch(e.target.value); setPage(1); }}
            style={{ fontSize: '0.8rem' }}
          />

          <select
            className="form-input"
            value={level}
            onChange={(e) => { setLevel(e.target.value); setPage(1); }}
            style={{ fontSize: '0.8rem' }}
          >
            <option value="">All Levels</option>
            <option value="DEBUG">DEBUG</option>
            <option value="INFO">INFO</option>
            <option value="WARN">WARN</option>
            <option value="ERROR">ERROR</option>
            <option value="FATAL">FATAL</option>
          </select>

          <select
            className="form-input"
            value={component}
            onChange={(e) => { setComponent(e.target.value); setPage(1); }}
            style={{ fontSize: '0.8rem' }}
          >
            <option value="">All Components</option>
            <option value="frontend">Frontend (Vercel)</option>
            <option value="backend">Backend (Render)</option>
          </select>

          <select
            className="form-input"
            value={environment}
            onChange={(e) => { setEnvironment(e.target.value); setPage(1); }}
            style={{ fontSize: '0.8rem' }}
          >
            <option value="">All Environments</option>
            <option value="production">Production</option>
            <option value="development">Development</option>
          </select>

          <input
            type="text"
            className="form-input"
            placeholder="Module (e.g. approval_queue)"
            value={moduleFilter}
            onChange={(e) => { setModuleFilter(e.target.value); setPage(1); }}
            style={{ fontSize: '0.8rem' }}
          />

          <input
            type="date"
            className="form-input"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
            style={{ fontSize: '0.8rem' }}
            title="Start Date"
          />

          <input
            type="date"
            className="form-input"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
            style={{ fontSize: '0.8rem' }}
            title="End Date"
          />
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Showing {logs.length} of {pagination.total} log entries
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              className="btn btn-secondary"
              onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
              style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem' }}
            >
              Sort: {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
            </button>
            <button
              className="btn btn-secondary"
              onClick={handleClearFilters}
              style={{ fontSize: '0.76rem', padding: '0.3rem 0.65rem' }}
            >
              Clear Filters
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          className="card"
          style={{
            padding: '0.85rem 1rem',
            borderColor: 'var(--status-danger-border)',
            backgroundColor: 'var(--status-danger-bg)',
            color: 'var(--status-danger-text)',
            fontSize: '0.85rem',
          }}
        >
          {errorMsg}
        </div>
      )}

      {/* B. Logs Explorer Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)', backgroundColor: 'var(--bg-tertiary, rgba(255,255,255,0.03))', textAlign: 'left' }}>
                <th style={{ padding: '0.75rem' }}>Timestamp</th>
                <th style={{ padding: '0.75rem' }}>Severity</th>
                <th style={{ padding: '0.75rem' }}>Env</th>
                <th style={{ padding: '0.75rem' }}>Component</th>
                <th style={{ padding: '0.75rem' }}>Module / Operation</th>
                <th style={{ padding: '0.75rem' }}>Message</th>
                <th style={{ padding: '0.75rem' }}>Request ID</th>
                <th style={{ padding: '0.75rem' }}>Status</th>
                <th style={{ padding: '0.75rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Loading system logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    No logs match the current filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const lvlStyle = LEVEL_STYLES[log.level] || LEVEL_STYLES.INFO;
                  return (
                    <tr
                      key={log.logId || log._id}
                      onClick={() => handleOpenDetail(log)}
                      style={{
                        borderBottom: '1px solid var(--border-color)',
                        cursor: 'pointer',
                      }}
                    >
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>
                        <span
                          style={{
                            padding: '0.18rem 0.45rem',
                            borderRadius: '4px',
                            fontSize: '0.7rem',
                            fontWeight: 700,
                            backgroundColor: lvlStyle.bg,
                            color: lvlStyle.color,
                            border: `1px solid ${lvlStyle.border}`,
                          }}
                        >
                          {log.level}
                        </span>
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textTransform: 'uppercase', fontSize: '0.7rem', color: 'var(--text-secondary)' }}>
                        {log.environment === 'production' ? 'PROD' : 'DEV'}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textTransform: 'capitalize' }}>
                        {log.component}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>
                        <div style={{ fontWeight: 600 }}>{log.module}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)' }}>{log.operation}</div>
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', maxWidth: '300px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {log.message}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', fontSize: '0.74rem' }} onClick={(e) => e.stopPropagation()}>
                        {log.requestId ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <span>{log.requestId.slice(0, 16)}…</span>
                            <button
                              className="btn btn-secondary"
                              onClick={() => handleCopy(log.requestId, 'Request ID copied')}
                              style={{ padding: '0.15rem 0.3rem' }}
                              title="Copy Request ID"
                            >
                              <Copy size={11} />
                            </button>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600 }}>
                        {log.statusCode ?? '—'}
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>
                        <button
                          className="btn btn-secondary"
                          onClick={(e) => { e.stopPropagation(); handleOpenDetail(log); }}
                          style={{ padding: '0.25rem 0.5rem', fontSize: '0.74rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                        >
                          <Eye size={12} /> View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.75rem 1rem',
            borderTop: '1px solid var(--border-color)',
          }}
        >
          <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              className="btn btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
            >
              <ChevronLeft size={14} /> Prev
            </button>
            <button
              className="btn btn-secondary"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
            >
              Next <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* C. Detailed Log Viewer Modal */}
      {selectedLog && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.65)',
            zIndex: 1000,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            padding: '1rem',
          }}
          onClick={() => setSelectedLog(null)}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '820px',
              maxHeight: '88vh',
              overflowY: 'auto',
              padding: '1.25rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800 }}>Log Entry Details</h3>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'monospace' }}>
                  {selectedLog.logId}
                </div>
              </div>
              <button className="btn btn-secondary" onClick={() => setSelectedLog(null)} style={{ padding: '0.35rem' }}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem', fontSize: '0.8rem' }}>
              <div><strong>Timestamp (UTC):</strong><br />{new Date(selectedLog.timestamp).toISOString()}</div>
              <div><strong>Environment:</strong><br />{selectedLog.environment}</div>
              <div><strong>Component:</strong><br />{selectedLog.component}</div>
              <div><strong>Module / Operation:</strong><br />{selectedLog.module} / {selectedLog.operation}</div>
              <div><strong>HTTP Endpoint:</strong><br />{selectedLog.httpMethod ? `${selectedLog.httpMethod} ${selectedLog.endpoint || ''}` : '—'}</div>
              <div><strong>Status / Duration:</strong><br />{selectedLog.statusCode ?? '—'} {selectedLog.durationMs != null ? `(${selectedLog.durationMs}ms)` : ''}</div>
              <div>
                <strong>Request ID:</strong><br />
                <span style={{ fontFamily: 'monospace' }}>{selectedLog.requestId || '—'}</span>
                {selectedLog.requestId && (
                  <button
                    className="btn btn-secondary"
                    onClick={() => handleCopy(selectedLog.requestId, 'Request ID')}
                    style={{ marginLeft: '0.4rem', padding: '0.15rem 0.35rem', fontSize: '0.7rem' }}
                  >
                    Copy
                  </button>
                )}
              </div>
              <div><strong>User Role:</strong><br />{selectedLog.userRole || '—'}</div>
            </div>

            <div>
              <strong style={{ fontSize: '0.82rem' }}>Full Message:</strong>
              <div style={{ marginTop: '0.35rem', padding: '0.75rem', borderRadius: '6px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)', fontSize: '0.85rem' }}>
                {selectedLog.message}
              </div>
            </div>

            {selectedLog.stackTrace && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: '0.82rem' }}>Stack Trace ({selectedLog.errorName || 'Error'}):</strong>
                  <button
                    className="btn btn-secondary"
                    onClick={() => handleCopy(selectedLog.stackTrace, 'Stack trace')}
                    style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                  >
                    Copy Stack
                  </button>
                </div>
                <pre style={{ marginTop: '0.35rem', padding: '0.75rem', borderRadius: '6px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)', fontSize: '0.74rem', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                  {selectedLog.stackTrace}
                </pre>
              </div>
            )}

            {selectedLog.metadata && (
              <div>
                <strong style={{ fontSize: '0.82rem' }}>Sanitized Metadata:</strong>
                <pre style={{ marginTop: '0.35rem', padding: '0.75rem', borderRadius: '6px', backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)', fontSize: '0.74rem', overflowX: 'auto' }}>
                  {JSON.stringify(selectedLog.metadata, null, 2)}
                </pre>
              </div>
            )}

            {/* Correlated Logs sharing Request ID */}
            {selectedLog.requestId && (
              <div>
                <strong style={{ fontSize: '0.82rem' }}>
                  Correlated Events Sharing Request ID ({selectedLog.requestId}):
                </strong>
                {loadingCorrelated ? (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                    Loading correlated events...
                  </div>
                ) : correlatedLogs.length === 0 ? (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                    No additional correlated logs found.
                  </div>
                ) : (
                  <div style={{ marginTop: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    {correlatedLogs.map((c) => (
                      <div
                        key={c.logId || c._id}
                        style={{
                          padding: '0.5rem 0.7rem',
                          borderRadius: '6px',
                          border: '1px solid var(--border-color)',
                          backgroundColor: 'var(--bg-primary)',
                          fontSize: '0.76rem',
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                        }}
                      >
                        <div>
                          <span style={{ fontWeight: 700 }}>[{c.component.toUpperCase()} / {c.level}]</span>{' '}
                          <span>{c.module}:{c.operation}</span> — {c.message}
                        </div>
                        <span style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                          {new Date(c.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SystemLogsView;
