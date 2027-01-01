import { Page, Request } from '@playwright/test';
import { Admin } from './support/admin';
import { fillSignIn, openFromMenu, reopen, signIn } from './support/steps';
import { expect, test } from './support/test';

const CAR = { licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' };

async function enterAsAdmin(page: Page, { email, password }: Admin): Promise<void> {
  await page.goto('/admin');
  await fillSignIn(page, email, password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('heading', { name: 'Service-uri' })).toBeVisible();
}

async function openShopOf(page: Page, name: string): Promise<void> {
  await page.getByRole('searchbox').fill(name);
  await page.getByRole('searchbox').press('Enter');
  await expect(page.getByRole('status').getByText('1 service', { exact: true })).toBeAttached();
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

/** There is one for the access of a shop, and one for its messages. */
function reasonFor(page: Page, step: string) {
  return page.getByRole('group', { name: step }).getByRole('textbox', { name: 'Motivul' });
}

test('locks a shop out of every open page, and lets it back in with everything', async ({
  page: owner,
  context,
  otherDevice,
  browser,
  shop,
  mechanic,
  records,
  admin,
}) => {
  // Five windows of four people. In WebKit that takes half of the usual 30 seconds.
  test.setTimeout(60_000);
  const car = await records.add('vehicles', CAR);
  await records.addWork(car);
  const { url } = await records.share(car);
  await signIn(owner, shop.owner);
  const secondTab = await context.newPage();
  await secondTab.goto(`/vehicles/${car}/edit`);
  await secondTab.getByRole('textbox', { name: 'Model' }).fill('Sandero');
  await signIn(otherDevice, mechanic);

  const office = await (await browser.newContext()).newPage();
  await enterAsAdmin(office, admin);
  await openShopOf(office, shop.name);
  await expect(office.getByRole('main')).not.toContainText(shop.owner.email);
  await expect(office.getByRole('main')).not.toContainText(shop.owner.fullName);
  await reasonFor(office, 'Suspendă accesul').fill('Trimite linkuri false');
  await office.getByRole('button', { name: 'Suspendă accesul' }).click();
  // Back in the list, where the search is still the same.
  await expect(office.getByRole('main')).toContainText('Suspendat');
  await expect(office.getByRole('heading', { name: 'Service-uri' })).toBeVisible();

  await secondTab.getByRole('button', { name: 'Salvează mașina' }).click();
  for (const page of [secondTab, owner]) {
    await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
  }
  await otherDevice.getByRole('link', { name: 'Lucrări', exact: true }).click();
  await expect(otherDevice.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
  await fillSignIn(owner, shop.owner.email, shop.owner.password);
  await owner.keyboard.press('Enter');
  await expect(owner.getByRole('alert')).toContainText('Accesul acestui service este suspendat.');
  const customer = await (await browser.newContext()).newPage();
  await customer.goto(url);
  await expect(customer.getByRole('heading', { name: 'Linkul nu mai este bun' })).toBeVisible();

  await office.getByRole('link', { name: shop.name }).click();
  await reasonFor(office, 'Redeschide accesul').fill('Lămurit la telefon');
  await office.getByRole('button', { name: 'Redeschide accesul' }).click();
  await expect(office.getByText(`${shop.name} poate intra din nou.`)).toBeAttached();
  await signIn(owner, shop.owner);
  await owner.goto(`/vehicles/${car}`);
  await expect(owner.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();
  await reopen(customer, url);
  await expect(customer.getByText('Dacia Logan')).toBeVisible();

  await owner.goto('/audit-log');
  await expect(owner.getByRole('heading', { name: 'Jurnal' })).toBeVisible();
  const log = owner.getByRole('main');
  await expect(log).toContainText('a suspendat accesul service-ului');
  await expect(log).toContainText('Trimite linkuri false');
  await expect(log).toContainText('a redeschis accesul service-ului');
  await expect(log).toContainText('Lămurit la telefon');
  await expect(log).not.toContainText(admin.email);
  await office.context().close();
  await customer.context().close();
});

test('stops the messages of a shop and lets them go again, and the shop reads why', async ({
  page: owner,
  otherDevice: office,
  mailbox,
  shop,
  records,
  admin,
}) => {
  test.setTimeout(60_000);
  const { version } = (await (await records.send('GET', '/shop')).json()) as { version: number };
  await records.send('PUT', '/shop', {
    ...{ name: shop.name, phone: '0264 555 018', currency: 'RON', language: 'RO', version },
  });
  await signIn(owner, shop.owner);
  await owner.goto('/shop/settings');
  await owner.getByRole('checkbox', { name: 'ITP' }).check();
  await owner.getByRole('button', { name: 'Salvează setările' }).click();
  await expect(owner.getByText('Setările au fost salvate.')).toBeVisible();

  await enterAsAdmin(office, admin);
  await openShopOf(office, shop.name);
  await reasonFor(office, 'Oprește mesajele').fill('Scrie unor străini');
  await office.getByRole('button', { name: 'Oprește mesajele' }).click();
  await expect(office.getByRole('heading', { name: 'Service-uri' })).toBeVisible();
  await expect(office.getByRole('main')).toContainText('mesaje oprite');

  const email = `${shop.owner.email.split('@')[0]}-client@example.test`;
  const day = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const customerId = await records.add('customers', {
    ...{ name: 'Ana Pop', phone: '0744 123 456', email },
    ...{ emailConsent: true, smsConsent: false, marketingConsent: false },
  });
  await records.add('vehicles', { ...CAR, customerId, inspectionExpiresOn: day });
  await owner.goto(`/customers/${customerId}`);
  const main = owner.getByRole('main');
  await expect(main).toContainText(
    'Nu primește mesaje: administratorul platformei a oprit mesajele service-ului.',
  );
  await owner.goto('/shop/settings');
  await expect(main).toContainText('Administratorul platformei a oprit mesajele service-ului');
  await main.getByRole('link', { name: 'Vezi jurnalul' }).click();
  await expect(main).toContainText('a oprit mesajele service-ului către clienți');
  await expect(main).toContainText('Scrie unor străini');
  expect(await mailbox.allTo(email)).toEqual([]);

  await office.getByRole('link', { name: shop.name }).click();
  await reasonFor(office, 'Pornește mesajele din nou').fill('Au dovedit acordurile');
  await office.getByRole('button', { name: 'Pornește mesajele din nou' }).click();
  await expect(office.getByText(`${shop.name} trimite din nou mesaje.`)).toBeAttached();
  await mailbox.nextLinkTo(email);
  await owner.goto('/shop/settings');
  await expect(main.getByRole('checkbox', { name: 'ITP' })).toBeChecked();
  await expect(main).not.toContainText('Administratorul platformei');
});

test('an admin and an owner in one browser know nothing of each other', async ({
  context,
  page: owner,
  shop,
  admin,
}) => {
  await signIn(owner, shop.owner);
  const office = await context.newPage();
  const asked: { readonly office: Request[]; readonly owner: Request[] } = {
    office: [],
    owner: [],
  };
  office.on('request', (request) => asked.office.push(request));
  owner.on('request', (request) => asked.owner.push(request));
  await enterAsAdmin(office, admin);
  await openFromMenu(owner, 'Clienți');
  await expect(owner.getByRole('heading', { name: 'Niciun client încă' })).toBeVisible();

  const toAdmin = asked.office.filter((request) => request.url().includes('/api/v1/admin/'));
  const headers = await Promise.all(toAdmin.map((request) => request.allHeaders()));
  expect(headers.filter((header) => 'cookie' in header)).toEqual([]);
  const tokens = headers.flatMap((header) =>
    'authorization' in header ? [header['authorization'].replace('Bearer ', '')] : [],
  );
  expect(new Set(tokens).size).toBe(1);
  const [token] = tokens;
  const ofShop = await Promise.all(asked.owner.map((request) => request.allHeaders()));
  expect(JSON.stringify(ofShop)).toContain('Bearer ');
  expect(JSON.stringify(ofShop)).not.toContain(token);
  for (const page of [office, owner]) {
    const kept = await page.evaluate(() =>
      JSON.stringify([
        location.href,
        history.state,
        Object.entries(localStorage),
        Object.entries(sessionStorage),
        document.cookie,
        document.documentElement.outerHTML,
      ]),
    );
    expect(kept).not.toContain(token);
  }
  const secrets = (await context.cookies()).map(({ value }) => value);
  expect(secrets).not.toContain(token);

  // The token is only in memory, so a reload is the end of it. The shop next door stays signed in.
  await office.reload();
  await expect(office.getByRole('heading', { name: 'Intră ca administrator' })).toBeVisible();
  await owner.reload();
  await expect(owner.getByRole('heading', { name: 'Niciun client încă' })).toBeVisible();
});

test('neither account opens the door of the other', async ({ page, shop, admin }) => {
  await page.goto('/admin');
  await fillSignIn(page, shop.owner.email, shop.owner.password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('alert')).toContainText('Emailul sau parola nu sunt corecte.');
  await expect(page.getByRole('heading', { name: 'Service-uri' })).toBeHidden();

  await page.goto('/sign-in');
  await fillSignIn(page, admin.email, admin.password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('alert')).toContainText('Emailul sau parola nu sunt corecte.');
  await page.goto('/vehicles');
  await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
});
