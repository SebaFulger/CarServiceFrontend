import { CDPSession, Page } from '@playwright/test';
import { SECURE_SITE, SLOWDOWN } from '../support/stack';
import { fillSignIn } from '../support/steps';
import { expect, test } from '../support/test';

const RUNS = 10;
/** From the specification: a mid-range phone over 4G. */
const LIMIT_MS = 3000;

/** The two kinds of 4G in the developer tools of Chrome: bytes a second, and milliseconds before each answer. */
const NETWORKS = {
  '4G': { downloadThroughput: 1_012_500, uploadThroughput: 168_750, latency: 165 },
  'slow 4G': { downloadThroughput: 180_000, uploadThroughput: 84_375, latency: 562.5 },
};

interface Visit {
  /** When what the person came for is on the screen. */
  readonly shown: number;
  /** When the processor has time for the person too: after this, nothing keeps it busy for five seconds. */
  readonly usable: number;
  /** What had arrived until it was on the screen. */
  readonly files: readonly File[];
}

interface File {
  readonly path: string;
  /** As they came over the network, so compressed. */
  readonly bytes: number;
}

test.setTimeout(900_000);
// A trace takes a picture of each step, and that takes time.
test.use({ baseURL: SECURE_SITE, ignoreHTTPSErrors: true, trace: 'off' });

for (const [name, network] of Object.entries(NETWORKS)) {
  test(`the first visit over ${name}`, async ({ browser, shop, records }) => {
    const vehicleId = await records.add('vehicles', {
      licensePlate: 'CJ 01 LUA',
      brand: 'Dacia',
      model: 'Logan',
    });
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
    const time = { startTime: '10:00', endTime: '11:00' };
    await records.add('appointments', { day, ...time, status: 'CONFIRMED', vehicleId });

    const landing: Visit[] = [];
    const signInPage: Visit[] = [];
    const afterSigningIn: Visit[] = [];
    const openedAgain: Visit[] = [];
    for (let run = 0; run < RUNS; run++) {
      const context = await browser.newContext();
      const page = await context.newPage();
      const browserTools = await context.newCDPSession(page);
      await browserTools.send('Network.enable');
      await browserTools.send('Network.emulateNetworkConditions', { offline: false, ...network });
      await browserTools.send('Emulation.setCPUThrottlingRate', { rate: SLOWDOWN });

      const openWithEmptyCache = async (address: string, awaited: string) => {
        await page.goto('about:blank');
        await browserTools.send('Network.clearBrowserCache');
        return measure(page, browserTools, awaited, async () => {
          await page.goto(address, { waitUntil: 'commit' });
        });
      };
      landing.push(await openWithEmptyCache('/', 'a[href="/register"]'));
      signInPage.push(await openWithEmptyCache('/sign-in', 'input[type=email]'));
      await fillSignIn(page, shop.owner.email, shop.owner.password);
      await page.evaluate(() => {
        addEventListener('submit', () => performance.mark('pressed'), { capture: true });
      });
      afterSigningIn.push(
        await measure(page, browserTools, 'main app-plate', async () => {
          await page.getByRole('button', { name: 'Intră în cont' }).click();
        }),
      );
      openedAgain.push(await openWithEmptyCache('/today', 'main app-plate'));
      await context.close();
    }

    report(`Landing page, nothing in the cache, ${name}`, landing);
    report(`Sign-in page, nothing in the cache, ${name}`, signInPage);
    report(`Start page, from pressing the button, ${name}`, afterSigningIn);
    report(`Start page, signed in, nothing in the cache, ${name}`, openedAgain);
    if (network === NETWORKS['4G']) {
      for (const visits of [landing, signInPage, afterSigningIn, openedAgain]) {
        expect.soft(middle(visits.map(({ usable }) => usable))).toBeLessThan(LIMIT_MS);
      }
    }
  });
}

/** Goes somewhere and waits for what the person came for. */
async function measure(
  page: Page,
  browserTools: CDPSession,
  awaited: string,
  go: () => Promise<void>,
): Promise<Visit> {
  const paths = new Map<string, string>();
  const files: File[] = [];
  const asked = ({ requestId, request }: { requestId: string; request: { url: string } }) => {
    paths.set(requestId, new URL(request.url).pathname);
  };
  const arrived = (file: { requestId: string; encodedDataLength: number }) => {
    const path = paths.get(file.requestId);
    if (path !== undefined) {
      files.push({ path, bytes: file.encodedDataLength });
    }
  };
  browserTools.on('Network.requestWillBeSent', asked);
  browserTools.on('Network.loadingFinished', arrived);
  await go();
  await page.waitForFunction((selector) => {
    const found = document.querySelector(selector)?.checkVisibility() === true;
    if (found) {
      performance.mark('shown');
    }
    return found;
  }, awaited);
  browserTools.off('Network.requestWillBeSent', asked);
  browserTools.off('Network.loadingFinished', arrived);

  const times = await page.evaluate(async () => {
    const moment = (name: string) => performance.getEntriesByName(name).at(-1)?.startTime;
    // Opening a page begins at 0, and pressing a button later than that.
    const begun = moment('pressed') ?? 0;
    const shown = moment('shown') ?? NaN;
    const QUIET_MS = 5000;
    const usable = await new Promise<number>((resolve) => {
      let busyUntil = shown;
      let quiet = setTimeout(resolve, QUIET_MS, busyUntil);
      new PerformanceObserver((tasks) => {
        for (const { startTime, duration } of tasks.getEntries()) {
          if (startTime + duration > busyUntil) {
            busyUntil = startTime + duration;
            clearTimeout(quiet);
            quiet = setTimeout(resolve, QUIET_MS, busyUntil);
          }
        }
      }).observe({ type: 'longtask', buffered: true });
    });
    return { shown: shown - begun, usable: usable - begun };
  });
  return { ...times, files };
}

function middle(numbers: readonly number[]): number {
  const sorted = [...numbers].sort((a, b) => a - b);
  return Math.round(
    (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2,
  );
}

function report(what: string, visits: readonly Visit[]): void {
  const line = (name: 'shown' | 'usable') => {
    const times = visits.map((visit) => Math.round(visit[name]));
    return `  ${name.padEnd(6)}  median ${middle(times)} ms, worst ${Math.max(...times)} ms  (${times.join(', ')})`;
  };
  const [{ files }] = visits;
  const kilobytes = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;
  const largest = [...files]
    .sort((a, b) => b.bytes - a.bytes)
    .slice(0, 10)
    .map(({ path, bytes }) => `    ${kilobytes(bytes).padStart(9)}  ${path}`);
  const total = files.reduce((sum, { bytes }) => sum + bytes, 0);
  process.stdout.write(
    [
      `\n${what}`,
      line('shown'),
      line('usable'),
      `  ${files.length} files with ${kilobytes(total)} until it is shown. The largest:`,
      ...largest,
      '',
    ].join('\n'),
  );
}
