import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PDFParse } from 'pdf-parse';

const capturedBuffers = [];

vi.mock('jspdf', async (importOriginal) => {
  const actual = await importOriginal();
  const RealJsPDF = actual.jsPDF || actual.default;
  class CapturingJsPDF extends RealJsPDF {
    constructor(...args) {
      super(...args);
      this.save = () => {
        const ab = this.output('arraybuffer');
        capturedBuffers.push(Buffer.from(ab));
        return this;
      };
    }
  }
  return { ...actual, default: CapturingJsPDF, jsPDF: CapturingJsPDF };
});

const {
  generateInventoryPDF,
  generateDailyProductionPDF,
  generateDailyUnifiedReportPDF,
} = await import('../../src/utils/pdfGenerator.js');

async function extractPdfText(buffer) {
  const parser = new PDFParse({ data: new Uint8Array(buffer) });
  try {
    const result = await parser.getText();
    return (result.text || '').replace(/\s+/g, ' ');
  } finally {
    await parser.destroy();
  }
}

describe('Real Generated PDF Binary Content Verification (pdf-parse)', () => {
  beforeEach(() => {
    capturedBuffers.length = 0;
  });

  it('generates real Inventory PDF binary containing persisted Chequered HR Coil, IS 3502, and rate 74500', async () => {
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
    expect(capturedBuffers.length).toBe(1);

    const text = await extractPdfText(capturedBuffers[0]);
    expect(text).toContain('SH-IS3502-9001');
    expect(text).toContain('IS 3502');
    expect(text).toContain('9.772');
    expect(text).toContain('74500');
    expect(text).not.toContain('59000');
  });

  it('generates real Daily Production PDF binary with persisted ProductionLog and no mock JOB-CTL-001', async () => {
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
    expect(capturedBuffers.length).toBe(1);
    const text = await extractPdfText(capturedBuffers[0]);
    expect(text).toContain('JOB-PLN-2026-888');
    expect(text).toContain('K-888');
    expect(text).toContain('IS 10748 GR 3');
    expect(text).toContain('11.250 MT');

    // Empty list must generate a PDF with zero mock JOB-CTL-001 rows
    generateDailyProductionPDF([]);
    expect(capturedBuffers.length).toBe(2);
    const emptyText = await extractPdfText(capturedBuffers[1]);
    expect(emptyText).not.toContain('JOB-CTL-001');
  });

  it('generates real Daily Unified Report PDF binary with CTL weights, wastage, and IST date', async () => {
    generateDailyUnifiedReportPDF({
      date: '2026-12-19',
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

    expect(capturedBuffers.length).toBe(1);
    const text = await extractPdfText(capturedBuffers[0]);
    expect(text).toContain('19 Dec 2026');
    expect(text).toContain('JOB-UNI-1');
    expect(text).toContain('SL-UNI-1');
    expect(text).toContain('4.850 MT');
    expect(text).toContain('0.150 MT');
  });
});
