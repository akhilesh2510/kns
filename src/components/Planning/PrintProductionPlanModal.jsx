import React, { useState, useMemo } from 'react';
import { Modal } from '../UI/Modal';
import { Printer, Download, Scissors, Layers, CheckCircle2, AlertCircle } from 'lucide-react';
import { generatePrintableProductionPlanPDF } from '../../utils/pdfGenerator';
import { formatDate } from '../../utils/formatters';

export const PrintProductionPlanModal = ({ isOpen, onClose, jobs = [] }) => {
  const [lineFilter, setLineFilter] = useState('All'); // 'All' | 'Cutting' | 'Slitting'
  const [shift, setShift] = useState('Day Shift (8:00 AM - 8:00 PM)');

  // Strictly sort jobs according to the production priority set: P1 Urgent -> P2 High -> P3 Normal, then manualRank
  const sortedJobs = useMemo(() => {
    let filtered = [...jobs];
    if (lineFilter !== 'All') {
      filtered = filtered.filter(j => j.processingType === lineFilter);
    }

    const getPriorityWeight = (p) => {
      if (!p) return 99;
      const str = String(p).toUpperCase();
      if (str.includes('P1') || str.includes('URGENT')) return 1;
      if (str.includes('P2') || str.includes('HIGH')) return 2;
      if (str.includes('P3') || str.includes('NORMAL')) return 3;
      return 4;
    };

    return filtered.sort((a, b) => {
      const pA = getPriorityWeight(a.priority);
      const pB = getPriorityWeight(b.priority);
      if (pA !== pB) return pA - pB;
      const rA = a.manualRank !== undefined ? a.manualRank : 999;
      const rB = b.manualRank !== undefined ? b.manualRank : 999;
      return rA - rB;
    });
  }, [jobs, lineFilter]);

  if (!isOpen) return null;

  const totalPlannedMT = sortedJobs.reduce((s, j) => s + (parseFloat(j.outputWeight) || 0), 0);
  const urgentCount = sortedJobs.filter(j => (j.priority || '').includes('P1')).length;
  const cuttingCount = sortedJobs.filter(j => j.processingType === 'Cutting').length;
  const slittingCount = sortedJobs.filter(j => j.processingType === 'Slitting').length;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPDF = () => {
    generatePrintableProductionPlanPDF(sortedJobs, { lineFilter, shift });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Printable Production Planning Directive & Schedule"
      maxWidth="1100px"
      footer={
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '1rem', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Showing <strong>{sortedJobs.length} Planned Jobs</strong> sorted strictly by Production Priority
          </div>

          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            <button type="button" onClick={onClose} className="btn btn-secondary" style={{ padding: '0.45rem 1rem' }}>
              Close
            </button>

            <button
              type="button"
              onClick={handleDownloadPDF}
              className="btn btn-outline"
              style={{ padding: '0.45rem 1.1rem', borderColor: 'var(--accent-border)', color: 'var(--accent-text)', fontWeight: '800' }}
            >
              <Download size={16} />
              <span>Download PDF Directive</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="btn btn-cta"
              style={{
                padding: '0.45rem 1.25rem',
                fontWeight: '800'
              }}
            >
              <Printer size={16} />
              <span>Print Plan Directive</span>
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Controls Bar */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
          padding: '0.75rem 1rem',
          backgroundColor: 'var(--bg-input)',
          borderRadius: 'var(--radius-md)',
          border: '1px solid var(--border-color)'
        }}>
          {/* Line Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '700' }}>Filter Line:</span>
            <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setLineFilter('All')}
                className={`btn ${lineFilter === 'All' ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.74rem', fontWeight: '800' }}
              >
                All Lines ({jobs.length})
              </button>
              <button
                type="button"
                onClick={() => setLineFilter('Cutting')}
                className={`btn ${lineFilter === 'Cutting' ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.74rem', fontWeight: '800' }}
              >
                <Scissors size={12} /> CTL Cutting ({cuttingCount})
              </button>
              <button
                type="button"
                onClick={() => setLineFilter('Slitting')}
                className={`btn ${lineFilter === 'Slitting' ? 'btn-primary' : 'btn-outline'}`}
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.74rem', fontWeight: '800' }}
              >
                <Layers size={12} /> Slitting ({slittingCount})
              </button>
            </div>
          </div>

          {/* Shift Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: '700' }}>Shift:</span>
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value)}
              className="input-field"
              style={{ padding: '0.25rem 0.6rem', fontSize: '0.76rem', fontWeight: '700' }}
            >
              <option value="Day Shift (8:00 AM - 8:00 PM)">Day Shift (8:00 AM - 8:00 PM)</option>
              <option value="Night Shift (8:00 PM - 8:00 AM)">Night Shift (8:00 PM - 8:00 AM)</option>
              <option value="General Shift (9:00 AM - 6:00 PM)">General Shift (9:00 AM - 6:00 PM)</option>
            </select>
          </div>
        </div>

        {/* Printable Document Sheet Preview */}
        <div 
          className="printable-directive-sheet"
          style={{
            backgroundColor: '#ffffff',
            color: '#292A28',
            padding: '1.5rem',
            borderRadius: 'var(--radius-md)',
            boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
            border: '2px solid #D7D2C7',
            fontFamily: 'system-ui, -apple-system, sans-serif'
          }}
        >
          {/* Sheet Header */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            borderBottom: '2.5px solid #292A28',
            paddingBottom: '0.85rem',
            marginBottom: '1rem'
          }}>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: '900', color: '#292A28', margin: 0, textTransform: 'uppercase', letterSpacing: '0.02em' }}>
                Kashi Nath Seth Ispat Pvt. Ltd.
              </h2>
              <div style={{ fontSize: '0.85rem', fontWeight: '800', color: '#B66B20', marginTop: '0.15rem' }}>
                FACTORY PRODUCTION DIRECTIVE &amp; CUTTING SCHEDULE
              </div>
              <div style={{ fontSize: '0.74rem', color: '#56554E', marginTop: '0.15rem' }}>
                Steel Processing Division • CTL Cut-to-Length &amp; Coil Slitting Operations
              </div>
            </div>

            <div style={{ textAlign: 'right', fontSize: '0.74rem', color: '#292A28' }}>
              <div><strong>Directive Date:</strong> {formatDate(new Date().toISOString())}</div>
              <div><strong>Line Filter:</strong> {lineFilter.toUpperCase()}</div>
              <div><strong>Shift:</strong> {shift}</div>
              <div style={{ color: '#78756C', fontSize: '0.7rem' }}>Generated: {new Date().toLocaleTimeString('en-IN')}</div>
            </div>
          </div>

          {/* KPI Summary Bar */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: '0.6rem',
            backgroundColor: '#F2F0EB',
            border: '1px solid #D7D2C7',
            borderRadius: '6px',
            padding: '0.65rem 0.85rem',
            marginBottom: '1rem'
          }}>
            <div>
              <span style={{ fontSize: '0.68rem', color: '#78756C', textTransform: 'uppercase', fontWeight: '700' }}>Total Jobs Planned</span>
              <div style={{ fontSize: '1rem', fontWeight: '900', color: '#292A28' }}>{sortedJobs.length} Jobs</div>
            </div>
            <div>
              <span style={{ fontSize: '0.68rem', color: '#78756C', textTransform: 'uppercase', fontWeight: '700' }}>Priority Order-Linked</span>
              <div style={{ fontSize: '1rem', fontWeight: '900', color: '#B66B20' }}>{urgentCount} P1 Urgent</div>
            </div>
            <div>
              <span style={{ fontSize: '0.68rem', color: '#78756C', textTransform: 'uppercase', fontWeight: '700' }}>Planned Output Weight</span>
              <div style={{ fontSize: '1rem', fontWeight: '900', color: '#22863A' }}>{totalPlannedMT.toFixed(3)} MT</div>
            </div>
            <div>
              <span style={{ fontSize: '0.68rem', color: '#78756C', textTransform: 'uppercase', fontWeight: '700' }}>Line Breakdown</span>
              <div style={{ fontSize: '0.82rem', fontWeight: '800', color: '#B66B20' }}>
                {cuttingCount} CTL • {slittingCount} Slit
              </div>
            </div>
          </div>

          {/* Directive Table */}
          {sortedJobs.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#78756C', fontSize: '0.88rem' }}>
              No production jobs currently queued for the selected filter.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.73rem', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: '#292A28', color: '#FDFCFA' }}>
                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Seq</th>
                    <th style={{ padding: '0.45rem 0.5rem' }}>Priority</th>
                    <th style={{ padding: '0.45rem 0.5rem' }}>Command / Job #</th>
                    <th style={{ padding: '0.45rem 0.5rem' }}>Machine</th>
                    <th style={{ padding: '0.45rem 0.5rem' }}>Master Coil &amp; Grade</th>
                    <th style={{ padding: '0.45rem 0.5rem' }}>Dimensions</th>
                    <th style={{ padding: '0.45rem 0.5rem' }}>Customer / Order</th>
                    <th style={{ padding: '0.45rem 0.5rem' }}>Cut / Slit Specifications</th>
                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'right' }}>Planned MT</th>
                    <th style={{ padding: '0.45rem 0.5rem', textAlign: 'center' }}>Operator Sign</th>
                  </tr>
                </thead>
                <tbody>
                  {sortedJobs.map((job, idx) => {
                    const isUrgent = (job.priority || '').includes('P1');
                    const isCutting = job.processingType === 'Cutting';

                    return (
                      <tr 
                        key={job.id} 
                        style={{ 
                          borderBottom: '1px solid #D7D2C7',
                          backgroundColor: idx % 2 === 0 ? '#ffffff' : '#F2F0EB'
                        }}
                      >
                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontWeight: '900', color: '#292A28' }}>
                          #{idx + 1}
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem' }}>
                          <span style={{
                            display: 'inline-block',
                            padding: '0.15rem 0.4rem',
                            borderRadius: '4px',
                            fontWeight: '800',
                            fontSize: '0.66rem',
                            backgroundColor: isUrgent ? '#fee2e2' : '#F2E0C2',
                            color: isUrgent ? '#b91c1c' : '#995515'
                          }}>
                            {job.priority || 'P3 - NORMAL'}
                          </span>
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem', fontWeight: '800', fontFamily: 'monospace', color: '#292A28' }}>
                          {job.command || job.id}
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem', color: '#56554E', fontWeight: '600' }}>
                          {isCutting ? `CTL ${job.machine || 'Machine 1'}` : 'Slitting Line 1'}
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem' }}>
                          <strong style={{ color: '#292A28' }}>{job.coilNo}</strong>
                          <div style={{ color: '#78756C', fontSize: '0.68rem' }}>{job.grade}</div>
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace', color: '#56554E' }}>
                          {job.thickness} × {job.width}
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem' }}>
                          <div style={{ fontWeight: '700', color: '#292A28' }}>
                            {job.customerName || (job.linkedOrder ? `Order #${job.linkedOrder}` : 'Stock Replenish')}
                          </div>
                          {job.linkedOrderId && (
                            <div style={{ fontSize: '0.66rem', color: '#78756C' }}>#{job.linkedOrderId}</div>
                          )}
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem' }}>
                          {isCutting && job.cutSizes && job.cutSizes.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                              {job.cutSizes.map((c, i) => (
                                <div key={i} style={{ fontFamily: 'monospace', color: '#292A28' }}>
                                  • {c.numPieces} pcs @ {c.cutLength}mm = <strong>{parseFloat(c.weight || 0).toFixed(3)} MT</strong>
                                </div>
                              ))}
                            </div>
                          ) : !isCutting && job.slitSizes && job.slitSizes.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                              {job.slitSizes.map((s, i) => (
                                <div key={i} style={{ fontFamily: 'monospace', color: '#292A28' }}>
                                  • {s.numSlits} slits @ {s.slitWidth}mm = <strong>{parseFloat(s.totalWeight || 0).toFixed(3)} MT</strong>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span style={{ color: '#78756C', fontStyle: 'italic' }}>Standard Production</span>
                          )}
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: '900', color: '#22863A' }}>
                          {parseFloat(job.outputWeight || 0).toFixed(3)} MT
                        </td>

                        <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', color: '#94a3b8', fontStyle: 'italic' }}>
                          [ &nbsp; ] ____________
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Signatures Block */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            marginTop: '2rem',
            paddingTop: '1.25rem',
            borderTop: '1.5px solid #cbd5e1',
            fontSize: '0.74rem',
            color: '#475569'
          }}>
            <div>
              <div style={{ borderBottom: '1px solid #94a3b8', width: '180px', marginBottom: '0.35rem' }} />
              <div>Prepared By: Production Planner</div>
            </div>

            <div>
              <div style={{ borderBottom: '1px solid #94a3b8', width: '180px', marginBottom: '0.35rem' }} />
              <div>Verified By: Plant Manager</div>
            </div>

            <div>
              <div style={{ borderBottom: '1px solid #94a3b8', width: '180px', marginBottom: '0.35rem' }} />
              <div>Shift Operator Sign &amp; Seal</div>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
