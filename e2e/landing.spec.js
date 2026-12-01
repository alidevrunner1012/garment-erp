const { test, expect } = require('@playwright/test');

test('landing reflects the live portal availability and has no horizontal overflow', async ({ page, request }) => {
  const portalResponse = await request.get('/api/public/portals');
  expect(portalResponse.ok()).toBe(true);
  const { portals } = await portalResponse.json();

  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'G.I.E-INV' })).toBeVisible();
  for (const portal of ['warehouse', 'factory', 'customer', 'office']) {
    const link = page.getByRole('link', { name: new RegExp(`Open ${portal} portal`, 'i') });
    await expect(link).toBeVisible();
    const expected = {
      available: 'Available',
      setup_required: 'Setup required',
      maintenance: 'Maintenance',
      not_enabled: 'Not enabled',
    }[portals[portal].status];
    await expect(link.getByText(expected)).toBeVisible();
    expect(await link.getAttribute('href')).toBeTruthy();
  }

  for (const width of [375, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(async () => page.evaluate(() => (
      document.documentElement.scrollWidth <= document.documentElement.clientWidth
    ))).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('local control panel shows portal health and the development outbox', async ({ page }) => {
  await page.goto('/garment-erp/#/dev');
  await expect(page.getByRole('heading', { name: 'Local Control Panel' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Demo credentials' })).toBeVisible();
  await expect(page.getByText('factory_admin')).toBeVisible();
  await expect(page.getByText('Gie@Demo2026').first()).toBeVisible();

  await page.goto('/garment-erp/#/dev/outbox');
  await expect(page.getByRole('heading', { name: /Development email outbox/ })).toBeVisible();
});

test('customer demo sessions show only permitted prices and load saleable products', async ({ page }) => {
  await page.goto('/garment-erp/#/customer/login');
  await page.getByLabel('Email or mobile').fill('demo@gie.local');
  await page.getByLabel('Password').fill('Gie@Demo2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('GIE Demo Garment 01')).toBeVisible();
  await expect(page.getByText(/₹\d+\.\d{2}/).first()).toBeVisible();
  await page.getByRole('button', { name: /Add/ }).first().click();
  await expect(page.getByRole('button', { name: 'Submit request (1)' })).toBeEnabled();

  await page.goto('/garment-erp/#/customer/login');
  await page.getByLabel('Email or mobile').fill('demo-unpriced@gie.local');
  await page.getByLabel('Password').fill('Gie@Demo2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('GIE Demo Garment 01')).toBeVisible();
  await expect(page.getByText(/₹\d+\.\d{2}/)).toHaveCount(0);

  await page.goto('/garment-erp/#/customer/login');
  await page.getByLabel('Email or mobile').fill('demo-pending@gie.local');
  await page.getByLabel('Password').fill('Gie@Demo2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Login unavailable')).toBeVisible();
});

test('warehouse manager can review pending customer portal registrations read-only', async ({ page }) => {
  await page.goto('/garment-erp/#/login');
  await page.getByPlaceholder('Enter your username').fill('manager1');
  await page.getByPlaceholder('Enter your password').fill('manager123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: /Manager Dashboard/ })).toBeVisible();
  await page.getByRole('link', { name: 'Customer Accounts' }).click();
  await expect(page.getByRole('heading', { name: 'Customer account approvals' })).toBeVisible();
  await expect(page.getByText('Read-only view of pending customer registrations.')).toBeVisible();
  await expect(page.getByText('demo-pending@gie.local')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Assign' })).toHaveCount(0);
});

test('factory and office demo sessions load their read-only overview pages', async ({ page }) => {
  await page.goto('/garment-erp/#/factory/login');
  await page.getByLabel('Username').fill('factory_admin');
  await page.locator('#factory-password').fill('Gie@Demo2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Factory dashboard' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Production pipeline' })).toBeVisible();

  await page.evaluate(() => localStorage.clear());
  await page.goto('/garment-erp/#/office/login');
  await page.getByLabel('Username').fill('manager1');
  await page.getByLabel('Password').fill('manager123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Office overview' })).toBeVisible();
  await expect(page.getByText('Read-only cross-portal reporting')).toBeVisible();
});
