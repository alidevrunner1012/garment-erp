const { defineConfig } = require('@playwright/test');
const { loadConfig } = require('./scripts/localConfig');

const config = loadConfig();
const baseURL = process.env.E2E_BASE_URL ||
  `${String(config.FRONTEND_URL || 'http://localhost:5173').split(',')[0].replace(/\/$/, '')}/garment-erp/`;

module.exports = defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
  },
  reporter: 'list',
});
