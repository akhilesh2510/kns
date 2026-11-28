import React, { useState } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useOrders } from '../../context/OrderContext';
import { useDb } from '../../context/DbContext';
import { useAuth } from '../../context/AuthContext';
import { getSheetsLedgerStock, saveDeletedLedgerKey } from '../../utils/sheetsLedger';
import { EditLedgerItemModal } from './EditLedgerItemModal';
import { Search, AlertCircle, Layers, Scissors, FileSpreadsheet, Trash2, Edit3 } from 'lucide-react';

export const SheetsStockRegister = () => {
  const { products, inwardLogs, deleteProduct } = useInventory();
  const { orders = [] } = useOrders();
  const { showToast } = useDb();
  const { showAccessRestricted } = useAuth();

  const [registerTab, setRegisterTab] = useState('Sheets'); // 'Sheets' or 'Slit Coils' or 'All'
  const [searchTerm, setSearchTerm] = useState('');
  const [descFilter, setDescFilter] = useState('All');

  const [appliedSearch, setAppliedSearch] = useState('');
  const [appliedDescFilter, setAppliedDescFilter] = useState('All');
  const [editingRow, setEditingRow] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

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

  // Get live ledger rows directly from the centralized sheets ledger module
  const parsedLedgerRows = getSheetsLedgerStock(products, inwardLogs, orders, registerTab);

  // Filter rows using Applied Search & Filter State
  const filteredRows = parsedLedgerRows.filter(row => {
    const matchesSearch = 
      !appliedSearch ||
      row.desc.toLowerCase().includes(appliedSearch.toLowerCase()) ||
      row.thk.includes(appliedSearch) ||
      row.width.includes(appliedSearch) ||
      row.length.includes(appliedSearch);

    const matchesDesc = appliedDescFilter === 'All' || row.desc === appliedDescFilter;

    return matchesSearch && matchesDesc;
  });

  // Format today's date DD.MM.YY
  const today = new Date();
  const dateStr = `${String(today.getDate()).padStart(2, '0')}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getFullYear()).slice(2)}`;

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

          <span className="badge badge-warning" style={{ fontSize: '0.75rem', padding: '0.35rem 0.75rem' }}>
            Date: {dateStr}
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
            {filteredRows.length === 0 ? (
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
