const { test, expect } = require('@playwright/test');

const signIn = async (page, username) => {
  await page.goto('/garment-erp/#/factory/login');
  await page.getByLabel('Username').fill(username);
  await page.locator('#factory-password').fill('Gie@Demo2026');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Factory dashboard' })).toBeVisible();
};

test('Factory F2 exposes materials to cutting and blocks fabric issue before lab release', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await signIn(page, 'factory_cutting');
  await expect(page.getByRole('link', { name: 'Materials' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Lab' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Materials' }).click();
  await expect(page.getByRole('heading', { name: 'Materials' })).toBeVisible();
  await page.getByRole('button', { name: 'Fabric issue' }).click();
  await page.getByLabel('Search').fill('DEMO-LOT-LAB-F2');

  const lot = page.getByLabel('Fabric lot');
  await expect.poll(async () => lot.locator('option').filter({ hasText: 'DEMO-LOT-LAB-F2' }).count()).toBe(1);
  await lot.selectOption(await lot.locator('option').filter({ hasText: 'DEMO-LOT-LAB-F2' }).getAttribute('value'));
  const buyerPo = page.getByLabel('Buyer PO for trace');
  await expect.poll(async () => buyerPo.locator('option').filter({ hasText: 'DEMO-BPO-F1' }).count()).toBe(1);
  await buyerPo.selectOption(await buyerPo.locator('option').filter({ hasText: 'DEMO-BPO-F1' }).getAttribute('value'));
  const roll = page.getByLabel('Roll');
  await expect.poll(async () => roll.locator('option').filter({ hasText: 'DEMO-ROLL-LAB-F2' }).count()).toBe(1);
  await roll.selectOption(await roll.locator('option').filter({ hasText: 'DEMO-ROLL-LAB-F2' }).getAttribute('value'));
  await page.getByRole('spinbutton', { name: 'Issue quantity' }).fill('1');
  await page.getByRole('button', { name: 'Issue to cutting' }).click();
  await expect(page.getByRole('alert')).toHaveText('Fabric lot must be lab-approved and bulk-released before cutting issue.');

  await page.getByRole('button', { name: 'Logout' }).first().click();
  await signIn(page, 'factory_lab_coordinator');
  await expect(page.getByRole('link', { name: 'Lab' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Materials' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Lab' }).click();
  await expect(page.getByRole('heading', { name: 'Fabric lab workflow' })).toBeVisible();
  await page.getByLabel('Search lot or status').fill('DEMO-LOT-LAB-F2');

  const sample = page.getByRole('row', { name: /DEMO-LOT-LAB-F2/ });
  await expect(sample).toBeVisible();
  await sample.getByRole('button', { name: 'Details / history' }).click();
  const details = page.getByRole('dialog', { name: 'Lab request details' });
  await expect(details.getByText('SAMPLE REQUESTED')).toBeVisible();
  await details.getByRole('button', { name: 'Approval history' }).click();
  await expect(details.getByText(/SAMPLE_REQUESTED/)).toBeVisible();
  await expect(details.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
