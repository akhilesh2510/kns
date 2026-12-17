import { test, expect } from '@playwright/test';
import { uiLogin, uiLogout } from '../helpers/authHelpers.js';

async function fetchDbState(page) {
  const res = await page.request.get('/api/test/verify-db');
  expect(res.ok()).toBe(true);
  const data = await res.json();
  expect(data.dbName).toBe('KNSPL_TESTING');
  return data;
}

test.describe('Full Browser E2E: Purchase Order & Production Planning Approval + Execution', () => {
  test('Purchase creates PO -> Admin rejects -> Purchase corrects & resubmits -> Admin approves -> persisted in MongoDB', async ({ page }) => {
    await uiLogin(page, 'Purchase');
    await page.goto('/#purchase_orders');

    // Open Create Purchase Order modal
    await page.getByRole('button', { name: /Create Purchase Order/i }).click();
    await page.locator('input[placeholder*="SAIL Bokaro" i]').first().fill('SAIL E2E Test Mill');
    // Ensure line item quantity & rate are filled if empty
    const qtyInput = page.locator('input[placeholder*="e.g. 25" i], input[placeholder*="MT" i]').first();
    if (await qtyInput.isVisible().catch(() => false)) {
      const val = await qtyInput.inputValue();
      if (!val || parseFloat(val) <= 0) await qtyInput.fill('5');
    }

    // Submit for Admin Approval
    await page.getByRole('button', { name: /Submit for Admin Approval/i }).click();
    await expect(page.getByText(/Submitted for Admin Approval/i).first()).toBeVisible({ timeout: 10000 });

    // Verify in MongoDB ApprovalQueue
    const dbAfterSubmit = await fetchDbState(page);
    const poApproval = dbAfterSubmit.approvalQueue.find((r) => r.requestType === 'PURCHASE_ORDER');
    expect(poApproval).toBeTruthy();

    await uiLogout(page);

    // Admin rejects with mandatory remarks
    await uiLogin(page, 'Admin');
    await page.goto('/#approvals');
    await expect(page.getByText(poApproval.referenceId).first()).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /^Reject$/i }).first().click();
    const remarkInput = page.getByRole('textbox').last();
    await remarkInput.waitFor({ state: 'visible', timeout: 5000 });
    await remarkInput.fill('Rate requires 2% revision');
    await page.getByRole('button', { name: /Confirm Reject|Reject Request/i }).first().click();

    await expect.poll(async () => (await fetchDbState(page)).rejectedOrders.length).toBeGreaterThan(0);

    await uiLogout(page);

    // Purchase opens Rejected Requests -> Correct & Resubmit
    await uiLogin(page, 'Purchase');
    await page.goto('/#rejected_orders');
    await expect(page.getByText(/Rate requires 2% revision/i).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /(Correct|Edit) & Resubmit/i }).first().click();

    await page.getByRole('button', { name: /Resubmit/i }).last().click();
    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.approvalQueue.filter((r) => r.requestType === 'PURCHASE_ORDER').length;
    }).toBeGreaterThan(0);

    await uiLogout(page);

    // Admin approves resubmitted PO
    await uiLogin(page, 'Admin');
    await page.goto('/#approvals');
    await page.getByRole('button', { name: /^Approve$/i }).first().click();
    await page.getByRole('button', { name: /Approve & Apply/i }).first().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.purchaseOrders.some((po) => po.poNumber === poApproval.referenceId);
    }).toBe(true);
  });

  test('Purchase creates Production Plan -> Admin approves -> Start -> Complete -> Add to Stock with source coil rate', async ({ page }) => {
    await uiLogin(page, 'Purchase');
    await page.goto('/#planning');

    await expect(page.getByText(/1\. Create Production Job/i)).toBeVisible({ timeout: 10000 });

    // Select seeded coil K-E2E-101 and submit production plan
    const coilInput = page.locator('input[placeholder*="K-3183" i]').first();
    await coilInput.fill('K-E2E-101');
    await page.getByRole('button', { name: /Submit Production Plan for Admin Approval/i }).click();

    // Wait for ApprovalQueue entry in MongoDB
    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.approvalQueue.filter((r) => r.requestType === 'PRODUCTION_PLAN').length;
    }).toBeGreaterThan(0);

    const dbPending = await fetchDbState(page);
    const planReq = dbPending.approvalQueue.find((r) => r.requestType === 'PRODUCTION_PLAN');
    expect(planReq).toBeTruthy();
    const jobId = planReq.referenceId;

    await uiLogout(page);

    // Admin approves the production plan
    await uiLogin(page, 'Admin');
    await page.goto('/#approvals');
    await expect(page.getByText(jobId).first()).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /^Approve$/i }).first().click();
    await page.getByRole('button', { name: /Approve & Apply/i }).first().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      const j = db.productionLogs.find((p) => p.id === jobId);
      return j?.status;
    }).toBe('Planned');

    // Open Planning -> Start Processing -> Complete -> Add to Stock
    await page.goto('/#planning');
    await expect(page.getByText(jobId).first()).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /Start Processing/i }).first().click();
    await page.getByRole('button', { name: /^Start Processing$/i }).last().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.productionLogs.find((p) => p.id === jobId)?.status;
    }).toBe('In Progress');

    await page.getByRole('button', { name: /Complete Processing/i }).first().click();
    await page.getByRole('button', { name: /Confirm Complete Processing/i }).first().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.productionLogs.find((p) => p.id === jobId)?.status;
    }).toBe('Completed');

    await page.getByRole('button', { name: /Add to Stock/i }).first().click();

    await expect.poll(async () => {
      const db = await fetchDbState(page);
      return db.productionLogs.find((p) => p.id === jobId)?.status;
    }).toBe('Stocked');

    // Verify finished sheet in MongoDB has source coil rate (71000) and single SheetsLedger entry
    const finalDb = await fetchDbState(page);
    const finishedSheets = finalDb.products.filter((p) => p.jobId === jobId && p.category === 'Sheets');
    const ledgerProd = finalDb.sheetsLedger.filter((l) => l.jobId === jobId && l.type === 'PRODUCTION');
    expect(finishedSheets.length).toBe(1);
    expect(finishedSheets[0].unitPrice).toBe(71000);
    expect(ledgerProd.length).toBe(1);
  });
});
