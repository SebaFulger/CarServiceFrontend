import { devices } from '@playwright/test';
import { open, signIn } from './support/steps';
import { expect, test } from './support/test';

/** What an iPhone keeps free for its clock and the camera. */
const CLOCK = 59;

test.use({ viewport: devices['iPhone 15'].viewport });

test('leaves no empty strip below a bar, and keeps the head of a page out of the clock', async ({
  page,
  shop,
}) => {
  // As long as the texts are a draft the server asks nobody.
  await page.route('**/api/v1/auth/refresh', async (route) => {
    const answer = await route.fetch();
    const session = (await answer.json()) as { user: object };
    const user = { ...session.user, termsToAccept: '2027-02-01' };
    await route.fulfill({ response: answer, json: { ...session, user } });
  });
  await signIn(page, shop.owner);
  await open(page, '/account');
  await page.evaluate((clock) => {
    document.documentElement.style.setProperty('--inset-top', `${clock}px`);
  }, CLOCK);
  const bar = page.getByRole('region', { name: 'Citește și acceptă termenii pentru service' });
  const heading = page.getByRole('heading', { level: 1 });
  await expect(bar).toBeVisible();

  const edges = async () => ({
    bar: (await bar.boundingBox()) ?? { y: 0, height: 0 },
    heading: (await heading.boundingBox()) ?? { y: 0, height: 0 },
  });
  const first = await edges();
  expect(first.bar.y).toBeGreaterThanOrEqual(CLOCK);
  const gap = first.heading.y - (first.bar.y + first.bar.height);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(CLOCK / 2);

  await page.evaluate(() => {
    window.scrollTo(0, 400);
  });
  expect((await edges()).heading.y).toBeGreaterThanOrEqual(CLOCK);
});
