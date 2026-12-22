import { test, expect } from '@playwright/test';
import { uiLogin, TEST_CREDENTIALS } from '../helpers/authHelpers.js';

async function fetchDbState(page) {
  const res = await page.request.get('/api/test/verify-db');
  expect(res.ok()).toBe(true);
  const data = await res.json();
  expect(data.dbName).toBe('KNSPL_TESTING');
  return data;
}

test.describe('E2E: Processed Coils -> Inventory, Factory Ledger, Reports & Audit Module', () => {
  test('Full lifecycle: Production Planning -> Stock -> Factory Ledger -> Reports (Processed Coils + Daily Ops) -> Audit Module -> Refresh & Navigation', async ({ page }) => {
    // Seed a dedicated test coil K-E2E-PROC-01 via authenticated API before UI login
    const loginRes = await page.request.post('/api/auth/login', {
      data: { email: TEST_CREDENTIALS.Admin.email, password: TEST_CREDENTIALS.Admin.password },
    });
    expect(loginRes.ok()).toBe(true);
    const { token } = await loginRes.json();
    const seedRes = await page.request.post('/api/db/insert', {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      data: {
        entity: 'Product',
        data: {
          sku: 'COIL-E2E-PROC-01',
          name: 'HR Master Coil 3.0mm (E2E Processed)',
          category: 'Coils',
          formFactor: 'Coil',
          materialType: 'Hot Rolled (HR)',
          grade: 'IS 2062 E250BR',
          coilNo: 'K-E2E-PROC-01',
          heatNumber: 'HT-E2E-PROC-1',
          thickness: 3.0,
          width: 1250,
          quantity: 12.0,
          unitPrice: 72000,
          supplierName: 'Tata Steel E2E',
          location: 'D-34/1',
        },
      },
    });
    expect(seedRes.ok()).toBe(true);

    await uiLogin(page, 'Admin');

    // 1. Open Inventory -> Coil Stock tab and verify coil K-E2E-PROC-01 is available
    await page.goto('/#inventory');
    await page.getByRole('button', { name: /Coil Stock/i }).first().click();
    await expect(page.getByText('K-E2E-PROC-01').first()).toBeVisible({ timeout: 10000 });

    // 2. Move coil through Production Planning workflow
    await page.goto('/#planning');
    await expect(page.getByText(/1\. Create Production Job/i)).toBeVisible({ timeout: 10000 });

    const coilInput = page.locator('input[placeholder*="K-3183" i]').first();
    await coilInput.fill('K-E2E-PROC-01');
    await page.getByRole('button', { name: /Rank Priority & Add Job/i }).first().click();

    // Wait for Planned job in MongoDB
    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.productionLogs.find((p) => p.coilNo === 'K-E2E-PROC-01' && p.status === 'Planned')?.id || null;
    }, { timeout: 15000 }).not.toBeNull();

    const dbPlanned = await fetchDbState(page);
    const job = dbPlanned.productionLogs.find((p) => p.coilNo === 'K-E2E-PROC-01' && p.status === 'Planned');
    const jobId = job.id;

    // 3. Start -> Complete -> Add to Stock
    await expect(page.getByText(jobId).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /Start Processing/i }).first().click();
    await page.getByRole('button', { name: /^Start Processing$/i }).last().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.productionLogs.find((p) => p.id === jobId)?.status;
    }, { timeout: 15000 }).toBe('In Progress');

    await page.getByRole('button', { name: /Complete Processing/i }).first().click();
    await page.getByRole('button', { name: /Confirm Complete Processing/i }).first().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.productionLogs.find((p) => p.id === jobId)?.status;
    }, { timeout: 15000 }).toBe('Completed');

    await page.getByRole('button', { name: /Add to Stock/i }).first().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      const j = db.productionLogs.find((p) => p.id === jobId);
      const outs = db.products.filter((p) => p.jobId === jobId);
      const ledgers = db.sheetsLedger.filter((l) => l.jobId === jobId && l.type === 'PRODUCTION');
      return j?.status === 'Stocked' && outs.length > 0 && ledgers.length === 1;
    }, { timeout: 15000 }).toBe(true);

    // 4. Verify Inventory output & Factory Ledger in MongoDB
    const dbAfterStock = await fetchDbState(page);
    const finishedOutputs = dbAfterStock.products.filter((p) => p.jobId === jobId);
    const ledgerEntries = dbAfterStock.sheetsLedger.filter((l) => l.jobId === jobId && l.type === 'PRODUCTION');
    expect(finishedOutputs.length).toBeGreaterThan(0);
    expect(ledgerEntries.length).toBe(1);

    // 5. Open Reports -> Processed Coils tab
    await page.goto('/#reports');
    await expect(page.getByRole('button', { name: /Processed Coils/i })).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /Processed Coils/i }).click();

    await expect(page.getByText('K-E2E-PROC-01').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(jobId).first()).toBeVisible({ timeout: 10000 });

    // Filter by Today and verify still visible
    await page.getByRole('button', { name: /^Today$/i }).click();
    await expect(page.getByText('K-E2E-PROC-01').first()).toBeVisible({ timeout: 5000 });

    // Reset to All Dates
    await page.getByRole('button', { name: /^All Dates$/i }).click();
    await expect(page.getByText('K-E2E-PROC-01').first()).toBeVisible({ timeout: 5000 });

    // 6. Open Daily Operations -> Factory Production
    await page.getByRole('button', { name: /Daily Operations/i }).click();
    await page.getByRole('button', { name: /2\. Factory Production/i }).click();
    await expect(page.getByText(jobId).first()).toBeVisible({ timeout: 10000 });

    // 7. Open System Audit Trail modal and search by Coil Number
    await page.getByRole('button', { name: /System Audit Trail/i }).click();
    await expect(page.getByText(/MongoDB Operations & Live Activity Logs/i)).toBeVisible({ timeout: 10000 });

    const auditSearch = page.locator('input[placeholder*="Search logs by SKU" i]').first();
    await auditSearch.fill('K-E2E-PROC-01');
    await expect(page.getByText(/ADD_TO_STOCK/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/COMPLETE_PROCESSING/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/START_PROCESSING/i).first()).toBeVisible({ timeout: 10000 });

    // Close modal
    await page.keyboard.press('Escape').catch(() => {});

    // 8. Refresh page, navigate away and return -> verify persistence
    await page.reload();
    await page.goto('/#inventory');
    await page.goto('/#reports');
    await page.getByRole('button', { name: /Processed Coils/i }).click();
    await expect(page.getByText('K-E2E-PROC-01').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(jobId).first()).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /System Audit Trail/i }).click();
    await page.locator('input[placeholder*="Search logs by SKU" i]').first().fill('K-E2E-PROC-01');
    await expect(page.getByText(/ADD_TO_STOCK/i).first()).toBeVisible({ timeout: 10000 });
  });
});
