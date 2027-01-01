import { Page, Request } from '@playwright/test';
import { signIn } from './support/steps';
import { expect, test } from './support/test';

const CAR = { licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' };

async function fillWork(page: Page, mileage: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Kilometraj' }).fill(mileage);
  await page.getByRole('textbox', { name: 'Ce s-a lucrat' }).fill('Frâne față');
}

async function addLine(page: Page, kind: string, line: readonly string[]): Promise<void> {
  await page.getByRole('button', { name: kind }).click();
  const [description, quantity, price] = line;
  const row = page.getByRole('group', { name: /^Rândul / }).last();
  await row.getByRole('textbox', { name: 'Descriere' }).fill(description);
  await row.getByRole('textbox', { name: 'Cantitate' }).fill(quantity);
  await row.getByRole('textbox', { name: /^Preț unitar/ }).fill(price);
}

test('takes a comma or a point for decimals, and shows the total of the server', async ({
  page,
  shop,
  records,
}) => {
  const car = await records.add('vehicles', CAR);
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}/service-records/new`);
  await fillWork(page, '125.000');
  await addLine(page, 'Adaugă manoperă', ['Manoperă', '1,5', '10,01']);
  await addLine(page, 'Adaugă piesă', ['Cablu', '0.333', '0.10']);
  await addLine(page, 'Adaugă piesă', ['Kit', '1', '1.980,50']);
  await page.getByRole('button', { name: 'Salvează lucrarea' }).click();

  // 15.015 is 15.02, 0.0333 is 0.03, and 1980.50.
  await expect(page.getByRole('heading', { name: 'Lucrare', exact: true })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('15,02');
  await expect(page.getByRole('main')).toContainText('1.995,55');
  await expect(page.getByRole('main')).toContainText('125.000 km');
});

test('refuses amounts that nobody can mean before anything is sent', async ({
  page,
  shop,
  records,
}) => {
  const car = await records.add('vehicles', CAR);
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}/service-records/new`);
  await fillWork(page, '125000');
  await addLine(page, 'Adaugă piesă', ['Cablu', '1,2345', '1,2,3']);
  let sent = 0;
  page.on('request', (request) => {
    sent += request.method() === 'POST' ? 1 : 0;
  });
  await page.getByRole('button', { name: 'Salvează lucrarea' }).click();
  await expect(page.getByText('Scrie cel mult trei zecimale.')).toBeVisible();
  await expect(page.getByText('Scrie doar suma, de exemplu 875,50.')).toBeVisible();
  expect(sent).toBe(0);
});

test('keeps fifty lines when the connection breaks while they are saved', async ({
  page,
  shop,
  records,
}) => {
  test.setTimeout(120_000);
  const car = await records.add('vehicles', CAR);
  await records.add('job-templates', {
    name: 'Revizie mare',
    lines: Array.from({ length: 49 }, (_, index) => ({
      kind: 'PART',
      description: `Piesa ${index + 1}`,
      quantity: 1,
      unitPrice: 2.5,
    })),
  });
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}/service-records/new`);
  await page.getByRole('button', { name: 'Adaugă o lucrare obișnuită' }).click();
  await page.getByRole('button', { name: 'Revizie mare' }).click();
  const lines = page.getByRole('group', { name: /^Rândul / });
  await expect(lines).toHaveCount(49);
  await addLine(page, 'Adaugă manoperă', ['Ultimul rând', '1', '0,01']);
  await expect(page.getByText('Încap cel mult 50 de rânduri.')).toBeVisible();
  // It stays in place and says that it is off, so Playwright would wait for it.
  await page.getByRole('button', { name: 'Adaugă piesă' }).click({ force: true });
  await expect(lines).toHaveCount(50);
  await fillWork(page, '125000');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  await page.route('**/api/v1/service-records', (route) => route.abort('connectionfailed'));
  const save = page.getByRole('button', { name: 'Salvează lucrarea' });
  await save.click();
  await expect(page.getByText(/Verifică în istoricul mașinii dacă lucrarea apare/)).toBeVisible();
  await expect(lines).toHaveCount(50);
  await expect(lines.last().getByRole('textbox', { name: 'Descriere' })).toHaveValue(
    'Ultimul rând',
  );
  await page.unroute('**/api/v1/service-records');
  await save.click();
  await expect(page.getByRole('heading', { name: 'Lucrare', exact: true })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('122,51');
});

test('does not let a mechanic lower the mileage', async ({ page, mechanic, records }) => {
  const car = await records.add('vehicles', CAR);
  await records.addWork(car);
  await signIn(page, mechanic);
  await page.goto(`/vehicles/${car}/service-records/new`);
  await fillWork(page, '124999');
  await expect(page.getByText('Mașina are deja 125.000 km.')).toBeVisible();
  await expect(page.getByText(/Doar proprietarul poate salva așa/)).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Gata' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Facturată' })).toHaveCount(0);
  const [answer] = await Promise.all([
    page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && response.url().endsWith('/service-records'),
    ),
    page.getByRole('button', { name: 'Salvează lucrarea' }).click(),
  ]);
  expect(answer.status()).toBe(409);
  await expect(page.getByRole('textbox', { name: 'Kilometraj' })).toHaveValue('124.999');
});

test('keeps a mechanic out of work that is invoiced', async ({ page, mechanic, records }) => {
  const car = await records.add('vehicles', CAR);
  const job = await records.addWork(car, { status: 'INVOICED' });
  await signIn(page, mechanic);
  await page.goto(`/service-records/${job}`);
  await expect(page.getByText(/Lucrarea este facturată/)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Modifică lucrarea' })).toHaveCount(0);
  await page.goto(`/service-records/${job}/edit`);
  await expect(page.getByRole('heading', { name: 'Nu mai poți schimba lucrarea' })).toBeVisible();
});

test('saves a lower mileage for an owner who says why', async ({ page, shop, records }) => {
  const car = await records.add('vehicles', CAR);
  await records.addWork(car);
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}/service-records/new`);
  await fillWork(page, '7');
  await page.getByRole('textbox', { name: 'De ce este corect așa' }).fill('Bord schimbat');
  await page.getByRole('button', { name: 'Salvează lucrarea' }).click();
  await expect(page.getByRole('heading', { name: 'Lucrare', exact: true })).toBeVisible();
  await page.goto('/audit-log');
  await expect(page.getByText('Bord schimbat')).toBeVisible();
});

test('finds as someone types, and never shows an older answer over a newer one', async ({
  page,
  shop,
  records,
}) => {
  const ana = await records.add('customers', { name: 'Ștefăniță Țurcanu', phone: '0744 123 456' });
  await records.add('vehicles', { ...CAR, customerId: ana });
  await signIn(page, shop.owner);
  const searchPage = page.getByRole('link', { name: 'Caută orice' });
  const box = page.getByRole('combobox', { name: 'Caută orice' });
  await expect(searchPage.or(box)).toBeVisible();
  if (await searchPage.isVisible()) {
    await searchPage.click();
  }
  // The first answer comes back long after the second.
  await page.route('**/api/v1/search?*', async (route) => {
    if (new URL(route.request().url()).searchParams.get('q') === 'st') {
      await new Promise((late) => setTimeout(late, 2_000));
      await route.fulfill({
        json: { customers: [{ id: ana, name: 'Răspuns vechi' }], vehicles: [], serviceRecords: [] },
      });
    } else {
      await route.continue();
    }
  });
  const isOld = (request: Request) =>
    request.url().includes('/search?q=st&') || request.url().endsWith('/search?q=st');
  // The page may call the older one off, or be told and not listen.
  const over = Promise.race([
    page.waitForEvent('requestfinished', isOld),
    page.waitForEvent('requestfailed', isOld),
  ]);
  await box.pressSequentially('st');
  await page.waitForRequest((request) => request.url().includes('/search?q=st'));
  await box.pressSequentially('efanita');
  const found = page.getByRole('option', { name: /Ștefăniță Țurcanu/ }).first();
  await expect(found).toBeVisible();
  await over;
  await page.evaluate(
    () =>
      new Promise((drawn) => {
        requestAnimationFrame(() => requestAnimationFrame(drawn));
      }),
  );
  await expect(page.getByText('Răspuns vechi')).toHaveCount(0);
  await expect(found).toBeVisible();

  await box.fill('+40744123456');
  await page
    .getByRole('option', { name: /Ștefăniță Țurcanu/ })
    .first()
    .click();
  const traces = await page.evaluate(() =>
    JSON.stringify([
      location.href,
      history.state,
      Object.entries(localStorage),
      Object.entries(sessionStorage),
    ]),
  );
  expect(traces).not.toMatch(/stefan|744123456/i);
  await page.goBack();
  expect(page.url()).not.toMatch(/stefan|744123456/i);
});
