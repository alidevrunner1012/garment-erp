const { test, expect } = require('@playwright/test');

test('warehouse manager cannot submit a shipment above the picked quantity', async ({ page }) => {
  await page.goto('/garment-erp/#/login');
  await page.getByPlaceholder('Enter your username').fill('manager1');
  await page.getByPlaceholder('Enter your password').fill('manager123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await expect(page.getByRole('heading', { name: /Manager Dashboard/ })).toBeVisible();

  await page.goto('/garment-erp/#/manager/shipments');
  await expect(page.getByRole('heading', { name: 'Warehouse shipments' })).toBeVisible();
  const orderSelect = page.getByLabel('Picked order');
  await expect.poll(async () => orderSelect.locator('option').count()).toBeGreaterThan(1);
  await orderSelect.selectOption({ index: 1 });

  const quantity = page.getByRole('spinbutton');
  const available = Number(await quantity.getAttribute('max'));
  expect(available).toBeGreaterThan(0);
  await quantity.fill(String(available + 1));
  await page.getByLabel('Shipment number').fill(`E2E-${Date.now()}`);
  await page.getByLabel('LR number').fill('E2E-LR');
  await page.getByLabel('Transporter').fill('E2E Transport');

  let createRequests = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/v1/warehouse/shipments')) createRequests += 1;
  });
  await page.getByRole('button', { name: 'Create shipment' }).click();
  expect(await quantity.evaluate((input) => input.validity.rangeOverflow)).toBe(true);
  expect(createRequests).toBe(0);
});
