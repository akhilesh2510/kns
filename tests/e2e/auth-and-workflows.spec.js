import { test, expect } from '@playwright/test';
import { uiLogin, uiLogout, TEST_CREDENTIALS } from '../helpers/authHelpers.js';

test.describe('Authentication, Session & Role-Based Routing', () => {
  test('rejects invalid credentials and keeps user on login screen', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /Sign In as Admin/i }).click();
    await page.locator('input[type="password"], input[type="text"]').first().fill('wrong-password-123');
    await page.locator('button[type="submit"]').click();

    await expect(page.getByText(/invalid|incorrect|failed/i).first()).toBeVisible({ timeout: 5000 });
    const token = await page.evaluate(() => localStorage.getItem('inventory_app_auth_token_v1'));
    expect(token).toBeFalsy();
  });

  test('authenticates Admin, preserves session on reload, and cleans URL hash on logout', async ({ page }) => {
    await uiLogin(page, 'Admin');
    await page.goto('/#reports');
    await expect(page.getByText(/Executive Steel Analytics|PDF Reports/i).first()).toBeVisible({ timeout: 10000 });

    await page.reload();
    await expect(page.getByText(/Executive Steel Analytics|PDF Reports/i).first()).toBeVisible({ timeout: 10000 });

    await uiLogout(page);
    expect(page.url()).not.toContain('#reports');
  });

  test('enforces role-specific access for Purchase and Sales users', async ({ page }) => {
    await uiLogin(page, 'Purchase');
    await expect(page.getByText(/Purchase Orders|Factory Inventory/i).first()).toBeVisible({ timeout: 10000 });
    await uiLogout(page);

    await uiLogin(page, 'Sales');
    await expect(page.getByText(/Sales Orders|Dealer Orders|Dashboard/i).first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Inventory, Slit Coils CTL, Production Planning, Factory Ledger & Reports E2E', () => {
  test('displays seeded Master Coil and Slit Coil with CTL button, Factory Ledger, Planning & Reports with zero console errors', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await uiLogin(page, 'Admin');

    // 1. Inventory & Slit Coils CTL button
    await page.goto('/#inventory');
    await expect(page.getByText('K-E2E-101').first()).toBeVisible({ timeout: 10000 });

    await page.getByRole('button', { name: /Slit Coil/i }).first().click();
    await expect(page.getByText('SL-E2E-201').first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /^CTL$/i }).first()).toBeVisible();

    // 2. Factory Sheets Ledger
    await page.getByRole('button', { name: /Factory Sheets Ledger/i }).click();
    await expect(page.getByText(/Factory Daily Stock & Movement Register/i)).toBeVisible({ timeout: 10000 });

    // 3. Production Planning with Cutting (CTL), Slit Coil CTL, Slitting Line
    await page.goto('/#planning');
    await expect(page.getByText(/1\. Create Production Job/i)).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /Cutting \(CTL\)/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Slit Coil CTL/i }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Slitting Line/i }).first()).toBeVisible();

    // 4. Reports -> Daily Operations -> 2. Factory Production
    await page.goto('/#reports');
    await page.getByRole('button', { name: /Daily Operations/i }).click();
    await page.getByRole('button', { name: /2\. Factory Production/i }).click();
    await expect(page.getByText(/Coil Number/i)).toBeVisible({ timeout: 10000 });

    expect(consoleErrors).toEqual([]);
  });
});
