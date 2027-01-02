import { Page } from '@playwright/test';
import { contentOf, signIn } from './support/steps';
import { expect, test } from './support/test';

/** Everything about people and the shop that a customer's link must not show. */
const SECRETS = {
  customer: { name: 'Zefira Țurcanu', phone: '0744 123 456', email: 'zefira@example.test' },
  notes: 'Plătește mereu târziu',
};

async function download(page: Page, button: string): Promise<{ name: string; content: Buffer }> {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: button }).click(),
  ]);
  return { name: file.suggestedFilename(), content: await contentOf(file) };
}

test('gives a customer the history with a link, until the shop stops it', async ({
  page,
  otherDevice,
  shop,
  records,
}) => {
  const customerId = await records.add('customers', SECRETS.customer);
  const car = await records.add('vehicles', {
    licensePlate: 'CJ 01 LUA',
    brand: 'Dacia',
    model: 'Logan',
    notes: SECRETS.notes,
    customerId,
  });
  await records.addWork(car);
  await records.addWork(car, { description: 'Lucrare neterminată', status: 'IN_PROGRESS' });
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  await page.getByRole('button', { name: 'Fă un link' }).click();
  const url = await page.getByRole('textbox', { name: 'Linkul pentru client' }).inputValue();
  const token = url.split('#')[1];
  expect(token.length).toBeGreaterThanOrEqual(43);

  const requests: string[] = [];
  otherDevice.on('request', (request) => {
    requests.push(`${request.url()} ${JSON.stringify(request.headers())}`);
  });
  await otherDevice.goto(url);
  await expect(otherDevice.getByRole('heading', { name: 'Ce s-a lucrat la mașină' })).toBeVisible();
  const shown = otherDevice.locator('body');
  await expect(shown).toContainText('Schimb ulei');
  await expect(shown).toContainText('390,50');
  await expect(shown).not.toContainText('Lucrare neterminată');
  for (const secret of [
    ...Object.values(SECRETS.customer),
    SECRETS.notes,
    shop.owner.fullName,
    shop.owner.email,
  ]) {
    await expect(shown).not.toContainText(secret);
  }
  // The links to the legal texts, and nothing of the app itself.
  await expect(otherDevice.getByRole('navigation')).toHaveAccessibleName(
    'Termeni și date personale',
  );

  // The link is a key. It must not lie around on the device, nor reach anyone but the API.
  const traces = await otherDevice.evaluate(async () => {
    const databases = (await indexedDB.databases()).map(({ name }) => name);
    return JSON.stringify([
      location.href,
      document.title,
      document.documentElement.outerHTML,
      history.state,
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      document.cookie,
      databases,
      performance.getEntriesByType('resource').map(({ name }) => name),
    ]);
  });
  expect(traces).not.toContain(token);
  expect(requests.filter((request) => request.includes(token))).toEqual([]);

  const pdf = await download(otherDevice, 'Descarcă PDF');
  expect(pdf.name).toBe('Lucrari CJ01LUA.pdf');
  expect(pdf.content.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.content.length).toBeGreaterThan(5_000);

  await otherDevice.reload();
  await expect(otherDevice.getByRole('heading', { name: 'Deschide din nou linkul' })).toBeVisible();

  await page.getByRole('button', { name: /^Oprește linkul făcut pe/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Oprește' }).click();
  await expect(page.getByText('Linkul nu mai merge.')).toBeAttached();
  await otherDevice.goto(url);
  await expect(otherDevice.getByRole('heading', { name: 'Linkul nu mai este bun' })).toBeVisible();
  await expect(shown).not.toContainText('CJ 01 LUA');
});

test('opens a second link in the same tab', async ({ page, records }) => {
  const plates = ['CJ 01 LUA', 'CJ 02 LUA'];
  const links = [];
  for (const licensePlate of plates) {
    const car = await records.add('vehicles', { licensePlate, brand: 'Dacia', model: 'Logan' });
    links.push((await records.share(car)).url);
  }
  await page.goto(links[0]);
  await expect(page.getByText(plates[0])).toBeVisible();
  await page.goto(links[1]);
  await expect(page.getByText(plates[1])).toBeVisible();
  await expect(page.getByText(plates[0])).toBeHidden();
});

test('downloads the report of a job', async ({ page, shop, records }) => {
  const car = await records.add('vehicles', {
    licensePlate: 'CJ 01 LUA',
    brand: 'Dacia',
    model: 'Logan',
  });
  const job = await records.addWork(car);
  await signIn(page, shop.owner);
  await page.goto(`/service-records/${job}`);
  const pdf = await download(page, 'Descarcă PDF');
  expect(pdf.name).toMatch(/^Lucrare CJ ?01 ?LUA 2026-01-15\.pdf$/);
  expect(pdf.content.subarray(0, 5).toString()).toBe('%PDF-');
});

test('downloads what the shop has written down, for owners only', async ({
  page,
  otherDevice,
  shop,
  mechanic,
  records,
}) => {
  const customerId = await records.add('customers', { name: '=1+1', phone: '+40744123456' });
  const car = await records.add('vehicles', {
    licensePlate: 'CJ 01 LUA',
    brand: 'Dacia',
    model: 'Logan',
    customerId,
  });
  await records.addWork(car, { description: 'Schimb ulei; filtru\nși altele' });
  await signIn(page, shop.owner);
  await page.goto('/exports');
  const cells: Record<string, string> = {
    'Descarcă clienții': `'=1+1`,
    'Descarcă mașinile': 'CJ01LUA',
    'Descarcă lucrările': '390,50',
  };
  for (const [button, cell] of Object.entries(cells)) {
    const { name, content } = await download(page, button);
    expect(name).toMatch(/^(Clienti|Masini|Lucrari) \d{4}-\d{2}-\d{2}\.csv$/);
    // Excel takes a file for UTF-8 only if it starts with this mark.
    expect([...content.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(content.toString()).toContain(cell);
  }

  await signIn(otherDevice, mechanic);
  await otherDevice.goto('/exports');
  await expect(otherDevice.getByRole('button', { name: 'Descarcă clienții' })).toHaveCount(0);
  await otherDevice.goto(`/vehicles/${car}`);
  await expect(otherDevice.getByRole('button', { name: 'Fă un link' })).toBeVisible();
});

test('asks for the password of the account behind a link to another email', async ({
  page,
  shop,
  records,
  mailbox,
}) => {
  const newEmail = `nou-${shop.owner.email}`;
  await records.send('POST', '/users/me/email-change', {
    newEmail,
    currentPassword: shop.owner.password,
  });
  await page.goto(await mailbox.nextLinkTo(newEmail));
  await page.getByRole('button').last().click();
  await expect(page.getByText(shop.name)).toBeVisible();
  await expect(page.getByText('Nu îți creezi un cont aici.')).toBeVisible();
  expect(page.url()).not.toContain('#');
  const password = page.getByLabel('Parola contului tău din acest service');
  await password.fill('parola-inventata');
  await password.press('Enter');
  await expect(page.getByText('Parola nu este corectă.')).toBeVisible();
  await password.fill(shop.owner.password);
  await password.press('Enter');
  await expect(page).toHaveURL(/\/sign-in/);
  await signIn(page, { ...shop.owner, email: newEmail });
});
