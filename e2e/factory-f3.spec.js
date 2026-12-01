const { test, expect } = require('@playwright/test');

const signIn = async (page, username) => {
  await page.goto('/garment-erp/#/factory/login');
  await page.getByLabel('Username').fill(username);
  await page.locator('#factory-password').fill('Gie@Demo2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Factory dashboard' })).toBeVisible();
};

test('Factory F3 creates a lay, shows over-cut eligibility, and records bundle rejection', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await signIn(page, 'factory_admin');
  const fixture = await page.evaluate(async () => {
    const token = localStorage.getItem('factory_erp_token');
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const request = async (path, options = {}) => {
      const response = await fetch(`/api${path}`, { ...options, headers: { ...headers, ...options.headers } });
      const data = await response.json();
      if (!response.ok) throw new Error(`${path}: ${data.message || `Factory fixture request failed (${response.status})`} ${JSON.stringify(data.details || [])}`);
      return data;
    };
    const [buyerResult, articleResult, rollResult] = await Promise.all([
      request('/v1/factory/masters/buyers?search=DEMO-BUYER-F1'),
      request('/v1/factory/masters/articles?search=DEMO-ART-F1'),
      request('/v1/factory/materials/rolls?search=DEMO-ROLL-RELEASED-F2&status=APPROVED'),
    ]);
    const buyer = buyerResult.items.find((item) => item.code === 'DEMO-BUYER-F1');
    const article = articleResult.items.find((item) => item.article_no === 'DEMO-ART-F1');
    const roll = rollResult.items.find((item) => item.roll_id === 'DEMO-ROLL-RELEASED-F2');
    if (!buyer || !article || !roll) throw new Error('F3 seeded Buyer, Article, or inspected fabric roll is missing');

    const buyerPoNo = `E2E-F3-${Date.now()}`;
    const poResult = await request('/v1/factory/pos', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({
        buyer_id: buyer._id,
        buyer_po_no: buyerPoNo,
        po_date: new Date().toISOString().slice(0, 10),
        delivery_date: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        lines: [{
          article_id: article._id,
          rate_per_piece_paise: 250000,
          matrix: [{ colour: 'Demo Navy', size: 'M', quantity: 2 }],
        }],
      }),
    });
    const po = await request(`/v1/factory/pos/${poResult.po._id}/confirm`, { method: 'POST' });
    await request('/v1/factory/materials/cutting/issues', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ lot_id: roll.lot_id._id, roll_id: roll._id, quantity_base: 1000, po_id: po.po._id }),
    });
    return { buyerPoNo, poNumber: po.po.po_number };
  });

  await page.getByRole('button', { name: 'Logout' }).first().click();
  await signIn(page, 'factory_cutting');
  await expect(page.getByRole('link', { name: 'Materials' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Masters' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Cutting' }).click();
  await expect(page.getByRole('heading', { name: 'Cutting orders' })).toBeVisible();
  await page.getByLabel('Search').fill(fixture.buyerPoNo);
  const order = page.getByRole('row', { name: new RegExp(fixture.buyerPoNo) });
  await expect(order).toBeVisible();
  await order.getByRole('button', { name: 'Create lay' }).click();

  const dialog = page.getByRole('dialog', { name: 'Create cutting lay' });
  const articleOption = dialog.getByLabel('Article · colour · size').locator('option').filter({ hasText: 'DEMO-ART-F1 · Demo Navy / M' });
  await dialog.getByLabel('Article · colour · size').selectOption(await articleOption.getAttribute('value'));
  const rollOption = dialog.getByLabel('Approved fabric roll').locator('option').filter({ hasText: 'DEMO-ROLL-RELEASED-F2' });
  await dialog.getByLabel('Approved fabric roll').selectOption(await rollOption.getAttribute('value'));
  await dialog.getByLabel('Marker ratio (e.g. 1:1)').fill('1:1');
  await dialog.getByLabel(/^Good cut quantity/).fill('3');
  await dialog.getByLabel(/^Fabric used/).fill('1.00');
  await dialog.getByRole('button', { name: 'Save lay and create bundles' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Only 2 pcs eligible, requested 3 pcs.');

  await dialog.getByLabel(/^Good cut quantity/).fill('2');
  await dialog.getByRole('button', { name: 'Save lay and create bundles' }).click();
  await expect(page.locator('p[role="status"]')).toContainText('1 bundles');
  await page.getByRole('button', { name: 'Markers and lays' }).click();
  const lay = page.getByRole('row', { name: new RegExp(fixture.poNumber) });
  await expect(lay).toBeVisible();
  await lay.getByRole('button', { name: 'Details' }).click();
  const layDetails = page.getByRole('dialog', { name: 'Cutting lay details' });
  await expect(layDetails.getByText('Cut 2 pcs')).toBeVisible();
  const challanResponsePromise = page.waitForResponse((response) => response.url().includes('/challan.pdf'));
  await layDetails.getByRole('button', { name: 'Download cutting challan PDF' }).click();
  const challanResponse = await challanResponsePromise;
  expect(challanResponse.headers()['content-type']).toContain('application/pdf');
  expect((await challanResponse.body()).subarray(0, 4).toString()).toBe('%PDF');
  await layDetails.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('button', { name: 'Bundles' }).click();
  const bundle = page.getByRole('row', { name: /BND-/ }).first();
  await expect(bundle).toBeVisible();
  await bundle.getByRole('button', { name: 'Details' }).click();
  const bundleDetails = page.getByRole('dialog', { name: 'Cutting bundle details' });
  await bundleDetails.getByRole('button', { name: 'Record cutting rejection' }).click();
  const rejectDialog = page.getByRole('dialog', { name: 'Reject cut bundle' });
  await rejectDialog.getByLabel('Rejected quantity (pcs)').fill('1');
  await rejectDialog.getByLabel('Reason').fill('Demo cutting damage');
  await rejectDialog.getByRole('button', { name: 'Record rejection' }).click();
  await expect(page.locator('p[role="status"]')).toContainText('Cutting rejection recorded');
  expect(errors).toEqual([]);
});
