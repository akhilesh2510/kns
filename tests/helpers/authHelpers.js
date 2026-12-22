import request from 'supertest';

export const TEST_CREDENTIALS = {
  Admin: {
    email: process.env.TEST_ADMIN_EMAIL || 'admin@kashinathsteels.com',
    password: process.env.TEST_ADMIN_PASSWORD || 'Udeshay2714#',
    roleLabel: 'Admin',
  },
  Purchase: {
    email: process.env.TEST_PURCHASE_EMAIL || 'purchase@kashinathsteels.com',
    password: process.env.TEST_PURCHASE_PASSWORD || 'Purchase2710',
    roleLabel: 'Purchase',
  },
  Sales: {
    email: process.env.TEST_SALES_EMAIL || 'sales@kashinathsteels.com',
    password: process.env.TEST_SALES_PASSWORD || 'Sales123',
    roleLabel: 'Sales',
  },
};

/**
 * Authenticates against the backend API and returns { token, user, headers }.
 */
export async function apiLogin(server, role = 'Admin') {
  const creds = TEST_CREDENTIALS[role];
  if (!creds) throw new Error(`Unknown test role: ${role}`);

  const res = await request(server)
    .post('/api/auth/login')
    .send({ email: creds.email, password: creds.password });

  if (res.status !== 200 || !res.body?.token) {
    throw new Error(`API login failed for ${role}: HTTP ${res.status} - ${JSON.stringify(res.body)}`);
  }

  return {
    token: res.body.token,
    user: res.body.user,
    headers: { Authorization: `Bearer ${res.body.token}` },
  };
}

/**
 * Playwright UI helper: logs in via the role-selection cards.
 */
export async function uiLogin(page, role = 'Admin') {
  const creds = TEST_CREDENTIALS[role];
  if (!creds) throw new Error(`Unknown test role: ${role}`);

  await page.goto('/');
  const roleBtn = page.getByRole('button', { name: new RegExp(`Sign In as ${creds.roleLabel}`, 'i') });
  await roleBtn.waitFor({ state: 'visible', timeout: 10000 });
  await roleBtn.click();

  const pwInput = page.locator('input[type="password"], input[type="text"]').first();
  await pwInput.waitFor({ state: 'visible', timeout: 5000 });
  await pwInput.fill(creds.password);

  await page.locator('button[type="submit"]').click();
  await page.waitForFunction(() => Boolean(localStorage.getItem('inventory_app_auth_token_v1')), {
    timeout: 10000,
  });
}

/**
 * Playwright UI helper: logs out cleanly and waits for the login screen.
 */
export async function uiLogout(page) {
  const logoutBtn = page.getByRole('button', { name: /log\s*out|sign\s*out/i }).first();
  if (await logoutBtn.isVisible().catch(() => false)) {
    await logoutBtn.click();
  } else {
    // Try opening mobile/sidebar menu if collapsed
    const menuBtn = page.locator('button[aria-label*="menu" i], button[title*="menu" i]').first();
    if (await menuBtn.isVisible().catch(() => false)) {
      await menuBtn.click();
    }
    await page.getByRole('button', { name: /log\s*out|sign\s*out/i }).first().click();
  }
  await page.getByRole('button', { name: /Sign In as Admin/i }).waitFor({ state: 'visible', timeout: 10000 });
}
