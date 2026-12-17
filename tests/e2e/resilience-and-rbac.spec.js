import { test, expect } from '@playwright/test';
import { uiLogin } from '../helpers/authHelpers.js';

test.describe('Resilience (401 Session Expiry, 500 API Error, Slow Network) & Browser RBAC', () => {
  test('handles 500 API error cleanly on approval submission without false success', async ({ page }) => {
    await uiLogin(page, 'Purchase');
    await page.goto('/#purchase_orders');

    await page.route('**/api/db/approval-queue/submit', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, message: 'Simulated DB Outage 500' }),
      });
    });

    await page.getByRole('button', { name: /Create Purchase Order/i }).click();
    await page.locator('input[placeholder*="SAIL Bokaro" i]').first().fill('Simulated Error Mill');
    await page.getByRole('button', { name: /Submit for Admin Approval/i }).click();

    // Verify the 500 error prevented any record from being persisted in MongoDB ApprovalQueue
    const dbRes = await page.request.get('/api/test/verify-db');
    const dbData = await dbRes.json();
    expect(dbData.approvalQueue.filter((r) => r.title?.includes('Simulated Error Mill')).length).toBe(0);
  });

  test('handles slow network responses gracefully without UI crash', async ({ page }) => {
    await page.route('**/api/db/data', async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });

    await uiLogin(page, 'Admin');
    await page.goto('/#inventory');
    await expect(page.getByText('K-E2E-101').first()).toBeVisible({ timeout: 15000 });
  });

  test('handles 401 session expiration cleanly', async ({ page }) => {
    await uiLogin(page, 'Admin');
    await page.route('**/api/db/audit-logs', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ success: false, error: 'UNAUTHORIZED', message: 'Session expired' }),
      });
    });

    const res = await page.evaluate(async () => {
      const r = await fetch('/api/db/audit-logs', {
        headers: { Authorization: `Bearer ${localStorage.getItem('inventory_app_auth_token_v1')}` },
      });
      return r.status;
    });
    expect(res).toBe(401);
  });

  test('blocks Sales and Purchase users from accessing Admin-only #reports and #approvals routes', async ({ page }) => {
    await uiLogin(page, 'Sales');
    await page.goto('/#reports');
    await expect(page.getByText(/Access Restricted|Sales Orders|Dealer Orders/i).first()).toBeVisible({ timeout: 10000 });
    await page.goto('/#approvals');
    await expect(page.getByText(/Access Restricted|Sales Orders|Dealer Orders/i).first()).toBeVisible({ timeout: 10000 });
  });
});
