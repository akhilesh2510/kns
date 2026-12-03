import React, { useState, useEffect, useCallback } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { saveDeletedLedgerKey } from '../../utils/sheetsLedger';
import { apiUrl, getAuthHeaders, getStoredAuthToken, safeFetchJson } from '../../utils/api';
import { EditLedgerItemModal } from './EditLedgerItemModal';
import { Search, AlertCircle, Layers, Scissors, FileSpreadsheet, Trash2, Edit3, RefreshCw, Calendar, Loader2 } from 'lucide-react';

const getTodayIstDate = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

export const SheetsStockRegister = () => {
  const { products, deleteProduct } = useInventory();
  const { showToast, latestDbData } = useDb();
  const { showAccessRestricted, isAuthenticated } = useAuth();

  const [registerTab, setRegisterTab] = useState('Sheets'); // 'Sheets' or 'Slit Coils' or 'All'
  const [selectedDate, setSelectedDate] = useState(getTodayIstDate);
  const [searchTerm, setSearchTerm] = useState('');
  const [descFilter, setDescFilter] = useState('All');

  const [appliedSearch, setAppliedSearch] = useState('');
  const [appliedDescFilter, setAppliedDescFilter] = useState('All');
  const [editingRow, setEditingRow] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [ledgerRows, setLedgerRows] = useState([]);
  const [dailyTransactions, setDailyTransactions] = useState([]);
  const [ledgerSummary, setLedgerSummary] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const fetchDailyLedger = useCallback(async () => {
    if (!isAuthenticated || !getStoredAuthToken()) return;
    setIsLoading(true);
    setLoadError('');
    try {
      const qs = new URLSearchParams({ date: selectedDate, tab: registerTab }).toString();
      const { res, data } = await safeFetchJson(apiUrl(`/api/db/sheets-ledger?${qs}`), {
        headers: getAuthHeaders(),
      });
      if (!res.ok || !data?.success) {
        throw new Error(data?.message || `Failed to load Factory Ledger (HTTP ${res.status})`);
      }
      setLedgerRows(Array.isArray(data.rows) ? data.rows : []);
      setDailyTransactions(Array.isArray(data.transactions) ? data.transactions : []);
      setLedgerSummary(data.summary || null);
    } catch (err) {
      setLoadError(err?.message || 'Unable to load Factory Ledger from server.');
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, selectedDate, registerTab]);

  useEffect(() => {
    fetchDailyLedger();
  }, [fetchDailyLedger, latestDbData, refreshKey]);

  const handleApplySheetFilters = () => {
    setAppliedSearch(searchTerm);
    setAppliedDescFilter(descFilter);
  };

  const handleResetSheetFilters = () => {
    setSearchTerm('');
    setDescFilter('All');
    setAppliedSearch('');
    setAppliedDescFilter('All');
  };

  // Authoritative rows from backend IST daily ledger endpoint
  const parsedLedgerRows = ledgerRows;

  // Filter rows using Applied Search & Filter State
  const filteredRows = parsedLedgerRows.filter(row => {
    const matchesSearch = 
      !appliedSearch ||
      String(row.desc || '').toLowerCase().includes(appliedSearch.toLowerCase()) ||
      String(row.thk || '').includes(appliedSearch) ||
      String(row.width || '').includes(appliedSearch) ||
      String(row.length || '').includes(appliedSearch);

    const matchesDesc = appliedDescFilter === 'All' || row.desc === appliedDescFilter;

    return matchesSearch && matchesDesc;
  });

  // Format selected IST date as DD.MM.YY
  const [yyyy, mm, dd] = (selectedDate || getTodayIstDate()).split('-');
  const dateStr = `${dd}.${mm}.${String(yyyy).slice(2)}`;

  return (
    <div className="glass-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Top Banner & Tab Switcher */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h3 style={{ fontSize: '1.05rem', fontWeight: '800', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <FileSpreadsheet size={20} color="var(--accent-primary)" /> Factory Daily Stock &amp; Movement Register (Ledger)
          </h3>
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            Plant Stock Ledger — Live Opening, Production Execution, Dispatch &amp; Closing Balances
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {/* Register Tab Switcher */}
          <button
            type="button"
            onClick={() => setRegisterTab('Sheets')}
            className={`btn ${registerTab === 'Sheets' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', fontWeight: '800', gap: '0.25rem' }}
          >
            <Scissors size={13} /> Cut Sheets Ledger
          </button>
          <button
            type="button"
            onClick={() => setRegisterTab('Slit Coils')}
            className={`btn ${registerTab === 'Slit Coils' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', fontWeight: '800', gap: '0.25rem' }}
          >
            <Layers size={13} /> Slit Coils Ledger
          </button>
          <button
            type="button"
            onClick={() => setRegisterTab('All')}
            className={`btn ${registerTab === 'All' ? 'btn-primary' : 'btn-outline'}`}
            style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', fontWeight: '800' }}
          >
            All Stock
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Calendar size={14} color="var(--accent-primary)" />
            <input
              type="date"
              value={selectedDate}
              max={getTodayIstDate()}
              onChange={(e) => setSelectedDate(e.target.value || getTodayIstDate())}
              className="input-field"
              style={{ padding: '0.28rem 0.5rem', fontSize: '0.76rem', width: 'auto' }}
              title="Select IST Business Date"
            />
          </div>

          <button
            type="button"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={isLoading}
            className="btn btn-outline"
            style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', fontWeight: '700', gap: '0.25rem' }}
          >
            <RefreshCw size={13} className={isLoading ? 'spin' : ''} /> Refresh
          </button>

          <span className="badge badge-warning" style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}>
            IST: {dateStr}
          </span>
        </div>
      </div>

      {/* Sheets Register Filter Toolbar with Apply Button */}
      <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 180px' }}>
          <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            type="text"
            placeholder="Search thickness, size, desc..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input-field"
            style={{ paddingLeft: '2.2rem', fontSize: '0.8rem' }}
          />
        </div>

        <select
          value={descFilter}
          onChange={(e) => setDescFilter(e.target.value)}
          className="select-field"
          style={{ width: '150px', fontSize: '0.8rem' }}
        >
          <option value="All">All Item Types</option>
          <option value="HR SHEET">HR SHEET</option>
          <option value="CR SHEET">CR SHEET</option>
          <option value="CRCA SHEET">CRCA SHEET</option>
          <option value="SLIT COIL">SLIT COIL</option>
        </select>

        <button
          type="button"
          onClick={handleApplySheetFilters}
          className="btn btn-primary"
          style={{ padding: '0.4rem 0.75rem', fontSize: '0.78rem', gap: '0.35rem' }}
        >
          <Search size={14} /> Apply Filters
        </button>

        <button
          type="button"
          onClick={handleResetSheetFilters}
          className="btn btn-outline"
          style={{ padding: '0.4rem 0.65rem', fontSize: '0.78rem' }}
        >
          🔄 Reset
        </button>
      </div>

      <div className="table-container" style={{ overflowX: 'auto' }}>
        <table 
          className="custom-table" 
          style={{ 
            width: '100%', 
            borderCollapse: 'collapse', 
            fontSize: '0.8rem',
            textAlign: 'center',
            minWidth: '780px'
          }}
        >
          <thead>
            {/* Top Section Headers */}
            <tr style={{ backgroundColor: 'var(--bg-table-head)', color: 'var(--text-primary)', fontWeight: '800' }}>
              <th colSpan={registerTab === 'Slit Coils' ? 4 : 5} style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'center', color: 'var(--text-primary)' }}>
                SPECIFICATION &amp; AVERAGE WEIGHT
              </th>
              <th colSpan={2} style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'center', color: 'var(--text-primary)' }}>
                Opening-{dateStr}
              </th>
              <th colSpan={2} style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'center', color: 'var(--accent-text)' }}>
                Production-{dateStr}
              </th>
              <th colSpan={2} style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'center', color: 'var(--cta-text)' }}>
                Dispatch-{dateStr}
              </th>
              <th colSpan={2} style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'center', color: 'var(--accent-text)' }}>
                Booked-{dateStr}
              </th>
              <th colSpan={2} style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'center', color: 'var(--status-success-text)' }}>
                Closing-{dateStr}
              </th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'center', color: 'var(--status-danger-text)' }}>
                Action
              </th>
            </tr>

            {/* Column Headers */}
            <tr style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-secondary)', fontWeight: '700' }}>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', textAlign: 'left' }}>DESC.</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem' }}>THK</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem' }}>WIDTH</th>
              {registerTab !== 'Slit Coils' && (
                <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem' }}>LENGTH</th>
              )}
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--cta-text)' }}>Average (kg)</th>
              
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem' }}>Nos.</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem' }}>Weight (kg)</th>

              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--accent-text)' }}>Nos.</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--accent-text)' }}>Weight (kg)</th>

              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--cta-text)' }}>Nos.</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--cta-text)' }}>Weight (kg)</th>

              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--accent-text)' }}>Nos.</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--accent-text)' }}>Weight (kg)</th>

              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--status-success-text)' }}>Nos.</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--status-success-text)' }}>Weight (kg)</th>
              <th style={{ border: '1px solid var(--border-color)', padding: '0.5rem', color: 'var(--status-danger-text)' }}>Manage</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && filteredRows.length === 0 ? (
              <tr>
                <td colSpan={registerTab === 'Slit Coils' ? 15 : 16} style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                    <Loader2 size={26} className="spin" color="var(--accent-primary)" />
                    <strong style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>Loading Factory Ledger ({dateStr})...</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Fetching authoritative IST daily transactions from MongoDB.</span>
                  </div>
                </td>
              </tr>
            ) : loadError ? (
              <tr>
                <td colSpan={registerTab === 'Slit Coils' ? 15 : 16} style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                    <AlertCircle size={26} color="var(--status-danger-text)" />
                    <strong style={{ fontSize: '1rem', color: 'var(--status-danger-text)' }}>Failed to Load Factory Ledger</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{loadError}</span>
                    <button
                      onClick={() => setRefreshKey((k) => k + 1)}
                      className="btn btn-primary"
                      style={{ padding: '0.35rem 0.75rem', fontSize: '0.76rem', marginTop: '0.2rem' }}
                    >
                      Retry
                    </button>
                  </div>
                </td>
              </tr>
            ) : filteredRows.length === 0 ? (
              <tr>
                <td colSpan={registerTab === 'Slit Coils' ? 15 : 16} style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
                    <AlertCircle size={26} color="var(--status-danger-text)" />
                    <strong style={{ fontSize: '1rem', color: 'var(--text-primary)' }}>No Ledger Data Available</strong>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No stock register rows match your search/filter criteria.</span>
                    <button
                      onClick={handleResetSheetFilters}
                      className="btn btn-outline"
                      style={{ padding: '0.3rem 0.65rem', fontSize: '0.75rem', marginTop: '0.2rem' }}
                    >
                      🔄 Reset Filters
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              filteredRows.map((row, idx) => {
                const thkNum = parseFloat(row.thk) || 1.6;
                const wNum = parseFloat(row.width) || 1250;
                const lNum = row.length === 'Coil' ? 1000 : (parseFloat(row.length) || 2500);

                // Average weight per piece in KG
                const avgKg = parseFloat(((thkNum * wNum * lNum * 7.85) / 1000000).toFixed(2));
                
                const opNos = parseInt(row.openingPcs) || 0;
                const opWtKg = Math.round(opNos * avgKg);

                const prNos = parseInt(row.productionPcs) || 0;
                const prWtKg = Math.round(prNos * avgKg);

                const dpNos = parseInt(row.dispatchPcs) || 0;
                const dpWtKg = Math.round(dpNos * avgKg);

                const bkNos = parseInt(row.bookedPcs) || 0;
                const bkWtKg = Math.round(bkNos * avgKg);

                // Closing Stock = Opening Stock + Production - booked quantity - dispatched quantity = closing quantity
                const clNos = Math.max(0, opNos + prNos - bkNos - dpNos);
                const clWtKg = Math.max(0, Math.round(clNos * avgKg));

                return (
                  <tr key={idx} style={{ backgroundColor: idx % 2 === 0 ? 'transparent' : 'var(--bg-surface-muted)' }}>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', textAlign: 'left', fontWeight: '800', color: 'var(--accent-text)' }}>
                      {row.desc}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', fontWeight: '700' }}>
                      {row.thk}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem' }}>
                      {row.width}
                    </td>
                    {registerTab !== 'Slit Coils' && (
                      <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem' }}>
                        {row.category === 'Slit Coils' ? '—' : row.length}
                      </td>
                    )}
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', fontWeight: '800', color: 'var(--cta-text)' }}>
                      {avgKg}
                    </td>

                    {/* Opening */}
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem' }}>
                      {opNos}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', fontWeight: '700' }}>
                      {opWtKg.toLocaleString('en-IN')}
                    </td>

                    {/* Production */}
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--accent-text)', fontWeight: '800' }}>
                      {prNos}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--accent-text)', fontWeight: '800' }}>
                      {prWtKg.toLocaleString('en-IN')}
                    </td>

                    {/* Dispatch */}
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--cta-text)' }}>
                      {dpNos}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--cta-text)', fontWeight: '700' }}>
                      {dpWtKg.toLocaleString('en-IN')}
                    </td>

                    {/* Booked */}
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--accent-text)', fontWeight: '800' }}>
                      {bkNos}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--accent-text)', fontWeight: '700' }}>
                      {bkWtKg.toLocaleString('en-IN')}
                    </td>

                    {/* Closing */}
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--status-success-text)', fontWeight: '800' }}>
                      {clNos}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.55rem', color: 'var(--status-success-text)', fontWeight: '800' }}>
                      {clWtKg.toLocaleString('en-IN')}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'center' }}>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: '600' }}>
                        🔒 Protected
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filteredRows.length > 0 && (() => {
            const summaryTotals = filteredRows.reduce((acc, row) => {
              const thkNum = parseFloat(row.thk) || 1.6;
              const wNum = parseFloat(row.width) || 1250;
              const lNum = row.length === 'Coil' ? 1000 : (parseFloat(row.length) || 2500);
              const avgKg = parseFloat(((thkNum * wNum * lNum * 7.85) / 1000000).toFixed(2));

              const op = parseInt(row.openingPcs) || 0;
              const pr = parseInt(row.productionPcs) || 0;
              const dp = parseInt(row.dispatchPcs) || 0;
              const bk = parseInt(row.bookedPcs) || 0;
              const cl = Math.max(0, op + pr - bk - dp);

              acc.opNos += op;
              acc.opWtKg += Math.round(op * avgKg);
              acc.prNos += pr;
              acc.prWtKg += Math.round(pr * avgKg);
              acc.dpNos += dp;
              acc.dpWtKg += Math.round(dp * avgKg);
              acc.bkNos += bk;
              acc.bkWtKg += Math.round(bk * avgKg);
              acc.clNos += cl;
              acc.clWtKg += Math.round(cl * avgKg);
              return acc;
            }, { opNos: 0, opWtKg: 0, prNos: 0, prWtKg: 0, dpNos: 0, dpWtKg: 0, bkNos: 0, bkWtKg: 0, clNos: 0, clWtKg: 0 });

            return (
              <tfoot>
                <tr style={{ backgroundColor: 'var(--bg-table-head)', borderTop: '2px solid var(--accent-primary)', fontWeight: '800' }}>
                  <td colSpan={registerTab === 'Slit Coils' ? 4 : 5} style={{ border: '1px solid var(--border-color)', padding: '0.6rem', textAlign: 'right', color: 'var(--text-primary)' }}>
                    TOTAL REGISTER SUMMARY:
                  </td>
                  {/* Opening */}
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--text-primary)' }}>
                    {summaryTotals.opNos.toLocaleString('en-IN')}
                  </td>
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--text-primary)' }}>
                    {summaryTotals.opWtKg.toLocaleString('en-IN')}
                  </td>
                  {/* Production */}
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--accent-text)' }}>
                    {summaryTotals.prNos.toLocaleString('en-IN')}
                  </td>
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--accent-text)' }}>
                    {summaryTotals.prWtKg.toLocaleString('en-IN')}
                  </td>
                  {/* Dispatch */}
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--cta-text)' }}>
                    {summaryTotals.dpNos.toLocaleString('en-IN')}
                  </td>
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--cta-text)' }}>
                    {summaryTotals.dpWtKg.toLocaleString('en-IN')}
                  </td>
                  {/* Booked */}
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--accent-text)' }}>
                    {summaryTotals.bkNos.toLocaleString('en-IN')}
                  </td>
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--accent-text)' }}>
                    {summaryTotals.bkWtKg.toLocaleString('en-IN')}
                  </td>
                  {/* Closing = Opening + Production - Booked - Dispatch */}
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--status-success-text)' }}>
                    {summaryTotals.clNos.toLocaleString('en-IN')}
                  </td>
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--status-success-text)' }}>
                    {summaryTotals.clWtKg.toLocaleString('en-IN')}
                  </td>
                  <td style={{ border: '1px solid var(--border-color)', padding: '0.6rem', color: 'var(--text-muted)', fontSize: '0.7rem' }}>
                    BALANCE
                  </td>
                </tr>
              </tfoot>
            );
          })()}
        </table>
      </div>

      {/* Authoritative Daily Transactions for Selected IST Date */}
      <div style={{ marginTop: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.85rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <h4 style={{ margin: 0, fontSize: '0.88rem', fontWeight: '800', color: 'var(--text-primary)' }}>
            Daily Movements on {dateStr} (IST) — {dailyTransactions.length} {dailyTransactions.length === 1 ? 'Entry' : 'Entries'}
          </h4>
          {ledgerSummary && (
            <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              Inward/Prod: <strong>{ledgerSummary.totalProductionMT?.toFixed(3)} MT</strong> • Outward/Dispatch: <strong>{ledgerSummary.totalDispatchMT?.toFixed(3)} MT</strong>
            </span>
          )}
        </div>
        {dailyTransactions.length === 0 ? (
          <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0 }}>
            No inward, production, dispatch, or adjustment transactions recorded on {dateStr} (IST).
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="custom-table" style={{ width: '100%', fontSize: '0.76rem', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-surface-elevated)', color: 'var(--text-secondary)' }}>
                  <th style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'left' }}>Time (IST)</th>
                  <th style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'left' }}>Type</th>
                  <th style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'left' }}>Description</th>
                  <th style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'left' }}>Size</th>
                  <th style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'right' }}>Weight (MT)</th>
                  <th style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'left' }}>Reference / Notes</th>
                </tr>
              </thead>
              <tbody>
                {dailyTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.4rem' }}>
                      {new Date(tx.timestamp).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.4rem', fontWeight: '700' }}>{tx.type}</td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.4rem' }}>{tx.desc}</td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.4rem' }}>{tx.size}</td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.4rem', textAlign: 'right', fontWeight: '700' }}>{Number(tx.weightMT || 0).toFixed(3)}</td>
                    <td style={{ border: '1px solid var(--border-color)', padding: '0.4rem', color: 'var(--text-secondary)' }}>
                      {tx.referenceId ? `[${tx.referenceId}] ` : ''}{tx.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Edit Sheet Ledger Item Modal */}
      {editingRow && (
        <EditLedgerItemModal
          isOpen={Boolean(editingRow)}
          onClose={() => setEditingRow(null)}
          ledgerRow={editingRow}
          onSaved={() => setRefreshKey(prev => prev + 1)}
        />
      )}
    </div>
  );
};
