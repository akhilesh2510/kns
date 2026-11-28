import React, { useState } from 'react';
import { Modal } from '../UI/Modal';
import { generateInventoryPDF } from '../../utils/pdfGenerator';
import { useAuth } from '../../context/AuthContext';
import { FileText, Download, CheckCircle2 } from 'lucide-react';

export const PdfExportModal = ({ isOpen, onClose, products, categories }) => {
  const { currentUser } = useAuth();
  const [filter, setFilter] = useState('all');
  const [reportTitle, setReportTitle] = useState('Inventory Audit & Stock Status');
  const [includeValuation, setIncludeValuation] = useState(true);

  const handleDownload = () => {
    generateInventoryPDF(products, {
      filter,
      title: reportTitle,
      includeValuation,
      userRole: currentUser.role
    });
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Download Inventory PDF Report"
      maxWidth="550px"
      footer={
        <>
          <button onClick={onClose} className="btn btn-secondary">
            Cancel
          </button>
          <button onClick={handleDownload} className="btn btn-primary">
            <Download size={16} />
            <span>Generate & Download PDF</span>
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* Banner */}
        <div 
          className="glass-card" 
          style={{
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.8rem',
            backgroundColor: 'var(--bg-input)'
          }}
        >
          <FileText size={28} color="var(--accent-primary)" />
          <div>
            <div style={{ fontSize: '0.9rem', fontWeight: '700', color: 'var(--text-primary)' }}>
              Custom PDF Report Engine
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Generates a formatted PDF document with summary statistics, table grid, timestamps & branding.
            </div>
          </div>
        </div>

        {/* Report Scope Filter */}
        <div className="input-group">
          <label className="input-label">Report Data Scope / Filter</label>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="select-field"
          >
            <option value="all">Full Inventory List (All Items)</option>
            <option value="low_stock">Low Stock Items Only (Reorder Required)</option>
            <option value="out_of_stock">Out of Stock Items Only</option>
            <optgroup label="Filter by Category">
              {categories.map(cat => (
                <option key={cat} value={cat}>Category: {cat}</option>
              ))}
            </optgroup>
          </select>
        </div>

        {/* Report Title */}
        <div className="input-group">
          <label className="input-label">Document Title Header</label>
          <input
            type="text"
            value={reportTitle}
            onChange={(e) => setReportTitle(e.target.value)}
            className="input-field"
            placeholder="e.g. Q3 Inventory Audit Report"
          />
        </div>

        {/* Checkbox Options */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.4rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', fontSize: '0.88rem' }}>
            <input
              type="checkbox"
              checked={includeValuation}
              onChange={(e) => setIncludeValuation(e.target.checked)}
              style={{ width: '16px', height: '16px', accentColor: 'var(--accent-primary)' }}
            />
            <span>Include Total Financial Valuation & Cost Summary in PDF</span>
          </label>
        </div>
      </div>
    </Modal>
  );
};
