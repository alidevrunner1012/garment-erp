const { test, expect } = require('@playwright/test');

test('Factory F1 opens a seeded Buyer PO and refuses a duplicate buyer PO number', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/garment-erp/#/factory/login');
  await page.getByLabel('Username').fill('factory_admin');
  await page.locator('#factory-password').fill('Gie@Demo2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Factory dashboard' })).toBeVisible();

  await page.getByRole('link', { name: 'Masters' }).click();
  await expect(page.getByRole('heading', { name: 'Factory masters' })).toBeVisible();
  const demoBuyer = page.getByRole('row', { name: /DEMO-BUYER-F1/ });
  await expect(demoBuyer).toBeVisible();
  await demoBuyer.getByRole('button', { name: 'Details' }).click();
  await page.getByRole('dialog', { name: 'Buyer details' }).getByRole('button', { name: 'History' }).click();
  await page.getByRole('dialog', { name: 'Buyer details' }).getByText('Buyers').waitFor();
  await page.getByRole('dialog', { name: 'Buyer details' }).getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('link', { name: 'BOM & Planning', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'BOM and planning' })).toBeVisible();
  await page.getByRole('button', { name: 'Requirement calculator' }).click();
  const planningPO = page.getByRole('combobox', { name: 'Buyer PO' });
  await planningPO.selectOption(await planningPO.locator('option').filter({ hasText: 'DEMO-BPO-F1' }).getAttribute('value'));
  await page.getByRole('button', { name: 'Calculate requirements' }).click();
  await expect(page.getByRole('heading', { name: 'Required vs available stock' })).toBeVisible();
  await page.getByRole('button', { name: 'T&A plan' }).click();
  await page.getByRole('button', { name: 'Build and save T&A plan' }).click();
  await expect(page.getByRole('heading', { name: 'Planned vs actual' })).toBeVisible();

  await page.getByRole('link', { name: 'Buyer PO', exact: true }).click();
  const demoRow = page.getByRole('row', { name: /DEMO-BPO-F1/ });
  await expect(demoRow).toBeVisible();
  await demoRow.getByRole('button', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { name: /^PO\/\d{2}-\d{2}\/\d{4}$/ })).toBeVisible();
  await expect(page.getByText('20 pieces · ₹50,000.00')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stage funnel' })).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  await page.getByRole('button', { name: 'Create PO' }).click();
  await page.getByRole('combobox', { name: 'Buyer' }).selectOption({ label: 'DEMO-BUYER-F1 · GIE Demo Buyer' });
  await page.getByRole('textbox', { name: 'Buyer PO number' }).fill('DEMO-BPO-F1');
  await page.getByRole('textbox', { name: 'Delivery date' }).fill('2027-01-15');
  await page.getByRole('combobox', { name: 'Article' }).selectOption({ label: 'DEMO-ART-F1 · GIE Demo Core Shirt' });
  await page.getByRole('spinbutton', { name: 'Rate per piece (₹)' }).fill('2500');
  await page.getByRole('combobox', { name: 'Size set' }).selectOption({ label: 'DEMO-SIZES-F1 · Demo Core Sizes' });
  await page.getByLabel('Demo Navy').check();
  await page.getByRole('spinbutton', { name: 'Demo Navy M quantity' }).fill('1');
  await page.getByRole('spinbutton', { name: 'Demo Navy L quantity' }).fill('1');
  await page.getByRole('button', { name: 'Create Buyer PO' }).click();

  await expect(page.getByRole('alert').filter({ hasText: 'Duplicate Buyer PO number' })).toBeVisible();
  await expect(page.getByRole('row', { name: /DEMO-BPO-F1/ })).toHaveCount(1);
  expect(errors).toEqual([]);
});
