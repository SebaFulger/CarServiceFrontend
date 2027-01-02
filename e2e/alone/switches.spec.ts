import { randomUUID } from 'node:crypto';
import { Browser, Page } from '@playwright/test';
import { Admin } from '../support/admin';
import { enterAsAdmin, open, signIn } from '../support/steps';
import { expect, test } from '../support/test';

const PASSWORD = 'patru cuvinte la intamplare';

/** The window of an admin, on the page of what can be switched off. */
async function openOffice(browser: Browser, admin: Admin): Promise<Page> {
  const office = await (await browser.newContext()).newPage();
  await enterAsAdmin(office, admin);
  return office;
}

async function change(office: Page, feature: string, button: string, why: string): Promise<void> {
  await office.getByRole('link', { name: new RegExp(`^${feature}`) }).click();
  await office.getByRole('textbox', { name: 'Motivul' }).fill(why);
  await office.getByRole('button', { name: button }).click();
  await expect(office.getByRole('heading', { level: 1, name: 'Platforma' })).toBeVisible();
}

const switchOff = (office: Page, feature: string, why: string) =>
  change(office, feature, 'Oprește pentru toți', why);
const switchOn = (office: Page, feature: string) =>
  change(office, feature, 'Pornește din nou', 'Merge din nou.');

// A test that fails must not leave anything off for the next one.
test.afterEach(async ({ browser, admin }) => {
  const office = await openOffice(browser, admin);
  const off = office.getByRole('link', { name: / Oprit din / });
  await expect(office.getByRole('link', { name: /^SMS-uri/ })).toBeVisible();
  while ((await off.count()) > 0) {
    await off.first().click();
    await office.getByRole('textbox', { name: 'Motivul' }).fill('Testul s-a terminat.');
    await office.getByRole('button', { name: 'Pornește din nou' }).click();
    await expect(office.getByRole('heading', { level: 1, name: 'Platforma' })).toBeVisible();
    await expect(office.getByRole('link', { name: /^SMS-uri/ })).toBeVisible();
  }
  await office.context().close();
});

test('takes no new shops for a while, and a link from before works again afterwards', async ({
  page,
  browser,
  request,
  mailbox,
  admin,
}) => {
  const email = `${randomUUID()}@example.test`;
  await request.post('/api/v1/auth/register', { data: { email, language: 'RO' } });
  const link = await mailbox.nextLinkTo(email);
  const office = await openOffice(browser, admin);
  await switchOff(office, 'Service-uri noi', 'Conturi false, una după alta.');
  await expect(office.getByRole('link', { name: /^Service-uri noi/ })).toContainText(
    'Conturi false, una după alta.',
  );

  await page.goto('/');
  await expect(page.getByText('Nu primim service-uri noi acum.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Creează cont pentru service' })).toBeHidden();
  await page.goto('/register');
  await expect(page.getByText('Nu primim service-uri noi acum.')).toBeVisible();
  await expect(page.getByRole('textbox')).toBeHidden();
  await page.goto(link);
  await page.getByRole('button', { name: 'Continuă' }).click();
  await expect(page.getByRole('alert')).toContainText('Un link primit deja merge atunci');

  await switchOn(office, 'Service-uri noi');
  await page.getByRole('button', { name: 'Continuă' }).click();
  await page.getByRole('textbox', { name: 'Numele service-ului' }).fill(`Service ${randomUUID()}`);
  await page.getByRole('textbox', { name: 'Numele tău' }).fill('Ana Țurcanu');
  await page.getByLabel('Parolă', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Creează contul' }).click();
  await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
  await office.context().close();
});

test('takes no photos for a while, and shows the ones that are there', async ({
  page,
  browser,
  shop,
  records,
  admin,
}) => {
  const car = await records.add('vehicles', {
    licensePlate: 'CJ 01 LUA',
    brand: 'Dacia',
    model: 'Logan',
  });
  const office = await openOffice(browser, admin);
  await switchOff(office, 'Poze și documente noi', 'Stocarea nu răspunde.');

  await signIn(page, shop.owner);
  await open(page, `/vehicles/${car}`);
  await expect(page.getByText('Acum nu se pot adăuga poze și documente.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Alege fișiere' })).toBeHidden();
  await open(page, '/shop');
  await expect(page.getByText('Acum nu se poate pune altă siglă.')).toBeVisible();

  await switchOn(office, 'Poze și documente noi');
  await open(page, `/vehicles/${car}`);
  await expect(page.getByRole('button', { name: 'Alege fișiere' })).toBeVisible();
  await office.context().close();
});

test('pauses the messages of every shop, and says whom to call meanwhile', async ({
  page,
  browser,
  shop,
  admin,
}) => {
  const office = await openOffice(browser, admin);
  await switchOff(office, 'Mesaje către clienți', 'Furnizorul trimite de două ori.');

  await signIn(page, shop.owner);
  await open(page, '/shop/settings');
  await expect(
    page.getByText('Mesajele către clienți sunt oprite o vreme, pentru toate service-urile.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Vezi pe cine suni' })).toBeVisible();
  await page.getByRole('link', { name: 'Vezi calendarul' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Calendar' })).toBeVisible();

  await switchOn(office, 'Mesaje către clienți');
  await open(page, '/shop/settings');
  await expect(page.getByRole('group', { name: 'Mesaje către clienți' })).toBeVisible();
  await expect(page.getByText('sunt oprite o vreme')).toBeHidden();
  await office.context().close();
});
