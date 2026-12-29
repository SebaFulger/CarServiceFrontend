import { APIRequestContext, Page } from '@playwright/test';
import { CAMERA, Photo, PLACE, takePhoto } from './support/photos';
import { Records } from './support/records';
import { signIn } from './support/steps';
import { expect, test } from './support/test';

const UPLOADS = '**/api/v1/uploads/attachments?*';
const CAR = { licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' };

interface StoredFile {
  readonly fileName: string;
  readonly contentType: string;
  readonly url: string;
}

async function storedFor(records: Records, vehicleId: string): Promise<readonly StoredFile[]> {
  const answer = await records.send('GET', `/attachments?vehicleId=${vehicleId}&size=100`);
  return ((await answer.json()) as { items: StoredFile[] }).items;
}

async function contentOf(request: APIRequestContext, { url }: StoredFile): Promise<Buffer> {
  const answer = await request.get(url);
  expect(answer.status()).toBe(200);
  return answer.body();
}

/** The input is behind a button, as the system's own window for choosing files cannot be tested. */
async function choose(page: Page, files: readonly Photo[]): Promise<void> {
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Alege fișiere' }).click(),
  ]);
  await chooser.setFiles([...files]);
}

test('stores a photo upright, smaller, and without the place where it was taken', async ({
  page,
  request,
  shop,
  records,
}) => {
  const car = await records.add('vehicles', CAR);
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  const photo = await takePhoto(page, 1);
  const secrets = [CAMERA, ...PLACE];
  expect(secrets.filter((secret) => photo.buffer.includes(secret))).toEqual(secrets);
  await choose(page, [photo]);

  const shown = page.getByRole('img', { name: /^Poza 1/ });
  await expect(shown).toBeVisible();
  const [stored] = await storedFor(records, car);
  const content = await contentOf(request, stored);
  expect(stored.contentType).toBe('image/jpeg');
  expect(secrets.filter((secret) => content.includes(secret))).toEqual([]);
  await shown.scrollIntoViewIfNeeded();
  await expect
    .poll(() =>
      shown.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight]),
    )
    .toEqual([1365, 2048]);
});

test('saves each of six photos once, although the connection breaks in the middle', async ({
  page,
  shop,
  records,
}) => {
  test.setTimeout(90_000);
  const car = await records.add('vehicles', CAR);
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  const photos = [];
  for (let number = 1; number <= 6; number++) {
    photos.push(await takePhoto(page, number));
  }
  let sent = 0;
  let signal = true;
  await page.route(UPLOADS, async (route) => {
    // The fourth never leaves the phone.
    signal &&= ++sent !== 4;
    await (signal ? route.continue() : route.abort('connectionfailed'));
  });
  await choose(page, photos);

  await expect(page.getByText('Nu ajungem la server.')).toBeVisible({ timeout: 30_000 });
  const waiting = page.getByRole('list', { name: 'Fișiere nesalvate încă' });
  await expect(waiting.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('Salvate până acum: 3 din 6.')).toBeAttached();
  signal = true;
  await page.getByRole('button', { name: 'Încearcă acum' }).click();

  await expect(waiting).toBeHidden({ timeout: 30_000 });
  const names = (await storedFor(records, car)).map(({ fileName }) => fileName).sort();
  expect(names).toEqual(photos.map(({ name }) => name));
});

test('does not save a photo twice when only the answer was lost', async ({
  page,
  shop,
  records,
  browserName,
}) => {
  test.skip(browserName === 'webkit', 'Playwright cannot pass on the body of a file there');
  const car = await records.add('vehicles', CAR);
  // The server gets the first photo and answers, and the page hears of a broken connection instead.
  let sent = 0;
  await page.route(UPLOADS, async (route) => {
    if (++sent === 1) {
      expect((await route.fetch()).status()).toBe(201);
      await route.abort('connectionreset');
    } else {
      await route.continue();
    }
  });
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  await choose(page, [await takePhoto(page, 1), await takePhoto(page, 2)]);
  await expect(page.getByText('Nu ajungem la server.')).toBeVisible();
  expect(await storedFor(records, car)).toHaveLength(1);
  await page.getByRole('button', { name: 'Încearcă acum' }).click();

  await expect(page.getByRole('img', { name: /^Poza 2/ })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Fișiere nesalvate încă' })).toBeHidden();
  const names = (await storedFor(records, car)).map(({ fileName }) => fileName).sort();
  expect(names).toEqual(['IMG_1.jpg', 'IMG_2.jpg']);
});

test('renews a session that is about to end before it sends a photo', async ({
  page,
  shop,
  records,
}) => {
  const car = await records.add('vehicles', CAR);
  await page.clock.install();
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  const photo = await takePhoto(page, 1);
  // Loading the page renews the session too. If the clock moves before that is done, the new token is not old.
  await expect(page.getByRole('button', { name: 'Alege fișiere' })).toBeVisible();
  // An access token lasts fifteen minutes. nginx refuses an old one while the photo is still being sent, and
  // Safari then sees no answer at all (ADR 0008).
  await page.clock.fastForward('14:30');
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') {
      asked.push(new URL(request.url()).pathname);
    }
  });
  await choose(page, [photo]);
  await expect(page.getByRole('img', { name: /^Poza 1/ })).toBeVisible();
  expect(asked).toEqual(['/api/v1/auth/refresh', '/api/v1/uploads/attachments']);
});

test('asks before a page with unsaved photos is left', async ({ page, shop, records }) => {
  const car = await records.add('vehicles', CAR);
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  await page.route(UPLOADS, (route) => route.abort('connectionfailed'));
  await choose(page, [await takePhoto(page, 1)]);
  await expect(page.getByText('Nu ajungem la server.')).toBeVisible();

  const [question] = await Promise.all([
    page.waitForEvent('dialog'),
    page.close({ runBeforeUnload: true }),
  ]);
  expect(question.type()).toBe('beforeunload');
  await question.dismiss();
  await expect(page.getByRole('list', { name: 'Fișiere nesalvate încă' })).toBeVisible();
});

test('keeps files that are no photo and no PDF on the phone, and says why', async ({
  page,
  shop,
  records,
}) => {
  const car = await records.add('vehicles', CAR);
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  let asked = 0;
  await page.route(UPLOADS, (route) => {
    asked++;
    return route.continue();
  });
  await choose(page, [
    { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('<script>1</script>') },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('text') },
    {
      name: 'big.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.concat([Buffer.from('%PDF-1.7'), Buffer.alloc(10 * 1024 * 1024)]),
    },
  ]);

  const waiting = page.getByRole('list', { name: 'Fișiere nesalvate încă' });
  await expect(waiting.getByText('Poza nu s-a putut deschide aici.')).toBeVisible();
  await expect(waiting.getByText('Merg doar poze și PDF-uri.')).toBeVisible();
  await expect(waiting.getByText('Fișierul este prea mare.')).toBeVisible();
  expect(asked).toBe(0);
  expect(await storedFor(records, car)).toHaveLength(0);
});

test('shows a logo to the shop and to its customers', async ({
  page,
  otherDevice,
  shop,
  records,
}) => {
  const car = await records.add('vehicles', CAR);
  await records.addWork(car);
  await signIn(page, shop.owner);
  await page.goto('/shop');
  const logo = await takePhoto(page, 3);
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Adaugă sigla' }).click(),
  ]);
  await chooser.setFiles(logo);
  const shown = page.getByRole('img', { name: `Sigla ${shop.name}` });
  await expect(shown).toBeVisible();
  const { logoUrl } = (await (await records.send('GET', '/shop')).json()) as { logoUrl: string };
  const stored = await (await page.request.get(logoUrl)).body();
  expect(stored.includes(CAMERA)).toBe(false);

  const { url } = await records.share(car);
  await otherDevice.goto(url);
  const seen = otherDevice.getByRole('banner').locator('img');
  await expect(seen).toBeVisible();
  await expect
    .poll(() => seen.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Șterge sigla' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Șterge' }).click();
  await expect(shown).toBeHidden();
  await otherDevice.goto('/');
  await otherDevice.goto(url);
  await expect(otherDevice.getByText('Dacia Logan')).toBeVisible();
  await expect(seen).toHaveCount(0);
});
