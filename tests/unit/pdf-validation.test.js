import { describe, it, expect, vi, beforeEach } from 'vitest';

const capturedTextCalls = [];
const capturedTableBodies = [];
const savedFilenames = [];

vi.mock('jspdf', () => {
  class MockJsPDF {
    constructor() {
      this.internal = {
        pageSize: {
          getWidth: () => 297,
          getHeight: () => 210,
        },
      };
      this.lastAutoTable = { finalY: 100 };
    }
    setFillColor() {}
    setDrawColor() {}
    setTextColor() {}
    setFont() {}
    setFontSize() {}
    setLineWidth() {}
    rect() {}
    roundedRect() {}
    line() {}
    addPage() {}
    text(content) {
      capturedTextCalls.push(String(content));
    }
    save(filename) {
      savedFilenames.push(filename);
    }
  }
  return { default: MockJsPDF, jsPDF: MockJsPDF };
});

vi.mock('jspdf-autotable', () => {
  return {
    default: (doc, opts) => {
      if (opts?.body) capturedTableBodies.push(opts.body);
      doc.lastAutoTable = { finalY: 140 };
    },
  };
});

const {
  generateInventoryPDF,
  generateDailyProductionPDF,
  generateDailyUnifiedReportPDF,
} = await import('../../src/utils/pdfGenerator.js');

describe('PDF Report Content Validation Against Persisted Records', () => {
  beforeEach(() => {
    capturedTextCalls.length = 0;
    capturedTableBodies.length = 0;
    savedFilenames.length = 0;
  });

  it('generateInventoryPDF renders persisted Chequered HR Coil, IS 3502, and exact unitPrice (no hardcoded 59000)', () => {
    const persistedProducts = [
      {
        sku: 'SHT-CHQ-9001',
        name: 'IS 3502 Cut Steel Sheets',
        category: 'Sheets',
        materialType: 'Chequered HR Coil',
        grade: 'IS 3502',
        coilNo: 'SH-IS3502-9001',
        size: '4.0mm x 1250mm x 2500mm',
        quantity: 9.772,
        unitPrice: 74500,
        supplier: 'SAIL',
      },
    ];

    generateInventoryPDF(persistedProducts, { filter: 'all' });

    const flatRows = capturedTableBodies.flat().map((r) => r.map((c) => (typeof c === 'object' ? c.content : c)));
    const sheetRow = flatRows.find((r) => r.includes('SH-IS3502-9001'));
    expect(sheetRow).toBeTruthy();
    expect(sheetRow).toContain('CHEQUERED HR COIL');
    expect(sheetRow).toContain('IS 3502');
    expect(sheetRow).toContain('9.772');
    expect(sheetRow).toContain(74500);
    expect(sheetRow).not.toContain(59000);
    expect(savedFilenames.length).toBe(1);
  });

  it('generateDailyProductionPDF renders persisted ProductionLog fields and never falls back to mock JOB-CTL-001', () => {
    const persistedJobs = [
      {
        id: 'JOB-PLN-2026-888',
        command: 'CMD-888',
        processingType: 'Cutting',
        coilNo: 'K-888',
        grade: 'IS 10748 GR 3',
        thickness: '3.0',
        cutLength: '2500',
        status: 'Stocked',
        producedWeightMT: 11.25,
      },
    ];

    generateDailyProductionPDF(persistedJobs);

    const flatRows = capturedTableBodies.flat().map((r) => r.map((c) => (typeof c === 'object' ? c.content : c)));
    const jobRow = flatRows.find((r) => r.includes('JOB-PLN-2026-888'));
    expect(jobRow).toBeTruthy();
    expect(jobRow).toContain('K-888');
    expect(jobRow).toContain('IS 10748 GR 3');
    expect(jobRow).toContain('11.250 MT');

    // Empty input must NOT inject mock JOB-CTL-001
    capturedTableBodies.length = 0;
    generateDailyProductionPDF([]);
    const emptyText = JSON.stringify(capturedTableBodies);
    expect(emptyText).not.toContain('JOB-CTL-001');
  });

  it('generateDailyUnifiedReportPDF maps MongoDB usedCoilWeight, producedWeightMT, and wastageMT accurately', () => {
    generateDailyUnifiedReportPDF({
      date: '2026-12-17',
      inwardLogs: [],
      dispatchLogs: [],
      productionLogs: [
        {
          id: 'JOB-UNI-1',
          processingType: 'CTL',
          machine: 'Machine 1',
          coilNo: 'SL-UNI-1',
          thickness: '2.0',
          width: '400',
          usedCoilWeight: 5.0,
          producedWeightMT: 4.85,
          wastageMT: 0.15,
        },
      ],
    });

    const allText = capturedTextCalls.join(' | ');
    expect(allText).toContain('4.850 MT');
    expect(allText).toContain('0.150 MT');
  });
});
