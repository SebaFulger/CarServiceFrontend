import { platform } from 'node:process';
import { defineConfig, devices } from '@playwright/test';
import { SITE, SLOWDOWN, WEBKIT } from './support/stack';

/**
 * These take the longest, and what they look at depends on the size of the screen. So each runs on one desktop and on one
 * phone, which are of the two browsers. The whole suite should take less than five minutes.
 */
const ONCE_FOR_EACH_SIZE = ['day.spec.ts', 'week.spec.ts', '*accessibility.spec.ts'];
/** These move the clock of the whole stack, which has to run with week/compose.yaml, so they run alone. */
const MOVES_THE_CLOCK = process.env['E2E_CLOCK'] !== undefined;
/** These measure time, so nothing may run next to them. A phone is what they ask about, and only Chromium can be slowed down. */
const MEASURES = SLOWDOWN > 0;
/** For each browser, because a list of its own replaces the one for all. */
const NOT_NOW = MOVES_THE_CLOCK || MEASURES ? [] : ['**/week/**', '**/speed/**', '**/alone/**'];

const PROJECTS = [
  { name: 'chromium', use: devices['Desktop Chrome'], testIgnore: NOT_NOW },
  {
    name: 'chromium-phone',
    use: devices['Pixel 7'],
    testIgnore: [...ONCE_FOR_EACH_SIZE, ...NOT_NOW],
  },
  // The slowest first, so that nobody waits for them alone in the end.
  { name: 'webkit-phone', use: devices['iPhone 15'], testIgnore: NOT_NOW },
  {
    name: 'webkit',
    use: devices['Desktop Safari'],
    testIgnore: [...ONCE_FOR_EACH_SIZE, ...NOT_NOW],
  },
];

const RUNNING = PROJECTS.filter(({ name }) => {
  if (MEASURES) {
    return name === 'chromium-phone';
  }
  const inWebKit = name.startsWith('webkit');
  return WEBKIT === undefined ? !inWebKit || platform !== 'darwin' : inWebKit;
});
/** What these switch off is off for every shop, so they begin when all others are over. */
const AFTERWARDS = {
  name: 'alone',
  use: devices['Desktop Chrome'],
  testMatch: '**/alone/**',
  dependencies: RUNNING.map(({ name }) => name),
  fullyParallel: false,
  workers: 1,
};
const IS_USUAL = WEBKIT === undefined && !MOVES_THE_CLOCK && !MEASURES;

export default defineConfig({
  testDir: MOVES_THE_CLOCK ? 'week' : MEASURES ? 'speed' : '.',
  workers: MOVES_THE_CLOCK || MEASURES ? 1 : undefined,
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
    // The browser in the container asks for the site through this machine, where it is on localhost.
    connectOptions:
      WEBKIT === undefined ? undefined : { wsEndpoint: WEBKIT, exposeNetwork: '<loopback>' },
  },
  projects: IS_USUAL ? [...RUNNING, AFTERWARDS] : RUNNING,
});
