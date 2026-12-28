import { defineConfig } from '@playwright/test';

const chromium = process.env.PW_CHROMIUM;
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: { baseURL: 'http://localhost:4173', viewport: { width: 1440, height: 900 }, ...(chromium ? { launchOptions: { executablePath: chromium } } : {}) },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
});
