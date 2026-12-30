import { defineConfig, devices } from '@playwright/test';
import { SITE } from './support/stack';

/**
 * These take the longest, and what they look at depends on the size of the screen. So each runs on one desktop and on one
 * phone, which are of the two browsers. The whole suite should take less than five minutes.
 */
const ONCE_FOR_EACH_SIZE = ['day.spec.ts', '*accessibility.spec.ts'];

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
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    { name: 'chromium-phone', use: devices['Pixel 7'], testIgnore: ONCE_FOR_EACH_SIZE },
    { name: 'webkit', use: devices['Desktop Safari'], testIgnore: ONCE_FOR_EACH_SIZE },
    { name: 'webkit-phone', use: devices['iPhone 15'] },
  ],
});
