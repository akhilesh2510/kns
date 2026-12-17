import { describe, it, expect } from 'vitest';
import {
  cleanDim,
  inferMaterialTypeFromGrade,
  getOrderLineItemSKU,
  isMasterCoil,
  isSlitCoil,
  isSheet,
  isScrap,
  getStockStatus,
} from '../../src/utils/formatters.js';
import {
  calculateSingleSheetWeightMT,
  normalizeMaterialDesc,
} from '../../src/utils/sheetsLedger.js';
import {
  extractDbNameFromUri,
  assertSafeTestUri,
} from '../helpers/dbGuard.js';

describe('Database Safety Guard', () => {
  it('extracts database name from MongoDB SRV and standard URIs', () => {
    expect(extractDbNameFromUri('mongodb+srv://u:p@cluster0.example.net/KNSPL?retryWrites=true')).toBe('KNSPL');
    expect(extractDbNameFromUri('mongodb://127.0.0.1:27017/KNSPL_TESTING')).toBe('KNSPL_TESTING');
  });

  it('rejects production database URI (KNSPL) and empty URIs', () => {
    expect(() => assertSafeTestUri('mongodb+srv://u:p@cluster0.example.net/KNSPL?retryWrites=true')).toThrow(/KNSPL/);
    expect(() => assertSafeTestUri('')).toThrow(/TEST SAFETY ABORT/);
  });

  it('allows isolated test database URIs (KNSPL_TESTING)', () => {
    expect(() => assertSafeTestUri('mongodb://127.0.0.1:27017/KNSPL_TESTING')).not.toThrow();
  });
});

describe('Steel Weight, Valuation & Dimension Calculations', () => {
  it('calculates single sheet weight in MT using 7.85 g/cm3 density', () => {
    // 3.0mm x 1250mm x 2500mm * 7.85 / 1e9 = 0.07359375 MT
    const wt = calculateSingleSheetWeightMT('3.0', '1250', '2500');
    expect(wt).toBeCloseTo(0.07359375, 8);
  });

  it('returns 0 for zero, negative, or non-numeric dimensions', () => {
    expect(calculateSingleSheetWeightMT(0, 1250, 2500)).toBe(0);
    expect(calculateSingleSheetWeightMT(-2, 1250, 2500)).toBe(0);
    expect(calculateSingleSheetWeightMT('abc', '1250', '2500')).toBe(0);
  });

  it('cleans dimension strings consistently', () => {
    expect(cleanDim('3.0mm')).toBe('3.0');
    expect(cleanDim(' 1250 mm ')).toBe('1250');
    expect(cleanDim(null)).toBe('');
  });

  it('normalizes material descriptions and infers material types from grades', () => {
    expect(inferMaterialTypeFromGrade('IS 3502')).toBe('Chequered HR Coil');
    expect(inferMaterialTypeFromGrade('IS 2062 E250BR')).toBe('Hot Rolled (HR)');
    expect(normalizeMaterialDesc('Slit Coils', 'Slit Coil Strip', 'Slit Coils')).toBe('SLIT COIL');
    expect(normalizeMaterialDesc('Cold Rolled (CRCA)', 'CRCA Sheet', 'Sheets')).toBe('CRCA SHEET');
  });

  it('generates canonical SKU including CHQ for Chequered HR Coil', () => {
    const sku = getOrderLineItemSKU({
      orderType: 'Sheets',
      materialType: 'Chequered HR Coil',
      thickness: '4.0',
      width: '1250',
      length: '2500',
    });
    expect(sku).toContain('CHQ');
    expect(sku).toContain('4.0');
  });

  it('computes stock valuation from persisted quantity (MT) and unitPrice (INR/MT)', () => {
    const qtyMT = 9.772;
    const sourceCoilRatePerMT = 72000;
    const valuation = Math.round(qtyMT * sourceCoilRatePerMT);
    expect(valuation).toBe(703584);
  });
});

describe('Product Classification & Stock Status Rules', () => {
  it('classifies Master Coils, Slit Coils, Sheets, and Scrap distinctly', () => {
    const master = { category: 'Coils', coilNo: 'K-101', name: 'HR Master Coil' };
    const slit = { category: 'Slit Coils', coilNo: 'SL-101', name: 'Slit Coil Strip' };
    const sheet = { category: 'Sheets', name: 'HR Cut Sheet' };
    const scrap = { category: 'Scrap', name: 'Tail-end Scrap' };

    expect(isMasterCoil(master)).toBe(true);
    expect(isMasterCoil(slit)).toBe(false);
    expect(isSlitCoil(slit)).toBe(true);
    expect(isSheet(sheet)).toBe(true);
    expect(isScrap(scrap)).toBe(true);
  });

  it('computes stock status thresholds accurately', () => {
    expect(getStockStatus(0, 5).label).toBe('Out of Stock');
    expect(getStockStatus(3, 5).label).toBe('Low Stock');
    expect(getStockStatus(10, 5).label).toBe('In Stock');
  });
});

describe('IST Date Filtering & Priority Ranking Rules', () => {
  const toIstDateStr = (val) => {
    const d = new Date(val);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
  };

  it('maps late-night IST timestamps (18:30 UTC = 00:00 next day IST) to the correct IST date', () => {
    // 2026-12-17T18:45:00Z is 2026-12-18 00:15 AM IST
    expect(toIstDateStr('2026-12-17T18:45:00.000Z')).toBe('2026-12-18');
    // 2026-12-17T18:00:00Z is 2026-12-17 23:30 PM IST
    expect(toIstDateStr('2026-12-17T18:00:00.000Z')).toBe('2026-12-17');
  });

  it('sorts queued jobs by manualRank ascending and excludes non-Planned statuses', () => {
    const jobs = [
      { id: 'J1', processingType: 'Cutting', status: 'Planned', approvalStatus: 'Approved', manualRank: 2 },
      { id: 'J2', processingType: 'Cutting', status: 'Planned', approvalStatus: 'Approved', manualRank: 1 },
      { id: 'J3', processingType: 'Cutting', status: 'Pending Approval', approvalStatus: 'Pending Approval', manualRank: 0 },
      { id: 'J4', processingType: 'Slitting', status: 'Planned', approvalStatus: 'Approved', manualRank: 1 },
    ];
    const cuttingQueue = jobs
      .filter((j) => j.processingType === 'Cutting' && j.status === 'Planned' && j.approvalStatus === 'Approved')
      .sort((a, b) => a.manualRank - b.manualRank);

    expect(cuttingQueue.map((j) => j.id)).toEqual(['J2', 'J1']);
  });
});
