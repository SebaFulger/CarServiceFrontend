import { defineConfig, devices } from '@playwright/test';
import { SITE } from './support/stack';

export default defineConfig({
  testDir: '.',
  outputDir: 'results',
  globalSetup: './support/stack.ts',
  fullyParallel: true,
  forbidOnly: Boolean(process.env['CI']),
  reporter: 'list',
  use: {
    baseURL: SITE,
    locale: 'ro-RO',
    timezoneId: 'Europe/Bucharest',
    trace: 'retain-on-failure',
  },
  // The full day is long and opens many windows, so it runs on one desktop and on one phone.
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'chromium-phone', use: devices['Pixel 7'], testIgnore: 'day.spec.ts' },
    { name: 'webkit', use: devices['Desktop Safari'], testIgnore: 'day.spec.ts' },
    { name: 'webkit-phone', use: devices['iPhone 15'] },
  ],
});
