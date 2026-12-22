import fs from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { PDFParse } from 'pdf-parse';
import { uiLogin } from '../helpers/authHelpers.js';

async function fetchDbState(page) {
  const res = await page.request.get('/api/test/verify-db');
  expect(res.ok()).toBe(true);
  const data = await res.json();
  expect(data.dbName).toBe('KNSPL_TESTING');
  return data;
}

test.describe('Slit Coil CTL -> Execution -> Immediate Reports Sync & Real PDF Download E2E', () => {
  test('clicks CTL on Slit Coil SL-E2E-201 -> Add to Stock -> navigates directly to Reports (no reload) & verifies downloaded PDF', async ({ page }) => {
    await uiLogin(page, 'Admin');
    await page.goto('/#inventory');

    // Open Slit Coils tab and click CTL button on SL-E2E-201
    await page.getByRole('button', { name: /Slit Coil/i }).first().click();
    await expect(page.getByText('SL-E2E-201').first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /^CTL$/i }).first().click();

    // Verify Planning opens with Slit Coil CTL selected and SL-E2E-201 populated
    await expect(page.getByText(/1\. Create Production Job/i)).toBeVisible({ timeout: 10000 });
    const coilInput = page.locator('input[placeholder*="K-3183" i]').first();
    await expect(coilInput).toHaveValue(/SL-E2E-201/i);

    // Submit CTL job as Admin (enters Priority Queue directly as Planned)
    await page.getByRole('button', { name: /Rank Priority & Add Job/i }).click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.productionLogs.filter((p) => p.processingType === 'CTL' && p.coilNo?.includes('SL-E2E-201')).length;
    }).toBeGreaterThan(0);

    const dbCreated = await fetchDbState(page);
    const ctlJob = dbCreated.productionLogs.find((p) => p.processingType === 'CTL' && p.coilNo?.includes('SL-E2E-201'));
    expect(ctlJob).toBeTruthy();

    // Start -> Complete -> Add to Stock
    await page.getByRole('button', { name: /Start Processing/i }).first().click();
    await page.getByRole('button', { name: /^Start Processing$/i }).last().click();
    await expect.poll(async () => (await fetchDbState(page)).productionLogs.find((p) => p.id === ctlJob.id)?.status).toBe('In Progress');

    await page.getByRole('button', { name: /Complete Processing/i }).first().click();
    await page.getByRole('button', { name: /Confirm Complete Processing/i }).first().click();
    await expect.poll(async () => (await fetchDbState(page)).productionLogs.find((p) => p.id === ctlJob.id)?.status).toBe('Completed');

    await page.getByRole('button', { name: /Add to Stock/i }).first().click();
    await expect.poll(async () => (await fetchDbState(page)).productionLogs.find((p) => p.id === ctlJob.id)?.status).toBe('Stocked');

    // Verify MongoDB: Finished Sheet inherits Slit Coil rate 69500, single SheetsLedger PRODUCTION & OUTWARD entries
    const dbStocked = await fetchDbState(page);
    const ctlSheets = dbStocked.products.filter((p) => p.jobId === ctlJob.id && p.category === 'Sheets');
    const ctlProdLedger = dbStocked.sheetsLedger.filter((l) => l.jobId === ctlJob.id && l.type === 'PRODUCTION');
    const ctlOutLedger = dbStocked.sheetsLedger.filter((l) => l.jobId === ctlJob.id && l.type === 'OUTWARD');

    expect(ctlSheets.length).toBe(1);
    expect(ctlSheets[0].unitPrice).toBe(69500);
    expect(ctlProdLedger.length).toBe(1);
    expect(ctlOutLedger.length).toBe(1);

    // Navigate directly via Sidebar WITHOUT reloading the page!
    await page.getByRole('button', { name: /PDF Reports & Audit/i }).click();
    await page.getByRole('button', { name: /Daily Operations/i }).click();
    await page.getByRole('button', { name: /2\. Factory Production/i }).click();

    await expect(page.getByText('SL-E2E-201').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText('CTL').first()).toBeVisible();

    // Trigger real browser PDF download (Export Daily Unified PDF) and parse its actual binary contents
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export Daily Unified PDF/i }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/i);

    const downloadPath = await download.path();
    const pdfBytes = await fs.readFile(downloadPath);
    const parser = new PDFParse({ data: new Uint8Array(pdfBytes) });
    try {
      const parsed = await parser.getText();
      expect(parsed.text).toContain('KASHI NATH SETH ISPAT');
      expect(parsed.text).toContain(ctlJob.id);
      expect(parsed.text).toContain('SL-E2E-201');
      expect(parsed.text).toContain('1.570 MT');
      expect(parsed.text).not.toContain('JOB-CTL-001');
    } finally {
      await parser.destroy();
    }
  });
});
