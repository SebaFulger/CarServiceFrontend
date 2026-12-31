import { randomUUID } from 'node:crypto';
import { Page } from '@playwright/test';
import { Records } from './support/records';
import { openFromMenu, signIn } from './support/steps';
import { expect, test } from './support/test';

const PHONE = '0744 123 456';

/** On the calendar of the shop, whatever the machine of the test thinks. */
function dayIn(days: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
  return new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
}

/** A customer who has agreed to emails, and one car of theirs. */
async function addCustomer(records: Records, licensePlate: string, papers: object = {}) {
  const email = `${randomUUID()}@example.test`;
  const consents = { emailConsent: true, smsConsent: false, marketingConsent: false };
  const customer = { name: 'Zefira Țurcanu', phone: PHONE, email, ...consents };
  const customerId = await records.add('customers', customer);
  const car = { licensePlate, brand: 'Dacia', model: 'Logan', customerId, ...papers };
  return { customerId, email, car, vehicleId: await records.add('vehicles', car) };
}

async function givePhone(records: Records, name: string): Promise<void> {
  const shop = (await (await records.send('GET', '/shop')).json()) as { version: number };
  await records.send('PUT', '/shop', {
    ...{ name, phone: '0264 555 018', currency: 'RON', language: 'RO', version: shop.version },
  });
}

/** Everything that a page leaves behind in its browser. */
function tracesOf(page: Page): Promise<string> {
  return page.evaluate(() =>
    JSON.stringify([
      location.href,
      document.title,
      document.documentElement.outerHTML,
      history.state,
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      document.cookie,
      performance.getEntriesByType('resource').map(({ name }) => name),
    ]),
  );
}

test('sends what the owner has seen, until the customer presses the link', async ({
  page,
  otherDevice,
  mailbox,
  shop,
  records,
}) => {
  const zefira = await addCustomer(records, 'CJ 01 LUA', { inspectionExpiresOn: dayIn(30) });
  await signIn(page, shop.owner);
  await page.goto('/shop/settings');
  await expect(page.getByRole('checkbox', { name: 'ITP' })).toBeDisabled();
  await givePhone(records, shop.name);
  await page.reload();

  const messages = page.getByRole('group', { name: 'Mesaje către clienți' });
  for (const box of await messages.getByRole('checkbox').all()) {
    await expect(box).not.toBeChecked();
  }
  await messages.getByText('Vezi un email întreg').click();
  const promised = (await messages.locator('.mail p').allTextContents()).map((text) =>
    text.trim().replace('B123ABC', 'CJ01LUA'),
  );
  const [sender] = await messages.locator('dd').allTextContents();
  await messages.getByRole('checkbox', { name: 'ITP' }).check();
  await messages.getByRole('checkbox', { name: 'RCA' }).check();
  await page.getByRole('button', { name: 'Salvează setările' }).click();
  await expect(page.getByText('Setările au fost salvate.')).toBeVisible();

  const address = await mailbox.nextLinkTo(zefira.email);
  const token = address.split('#')[1];
  const [email, ...others] = await mailbox.allTo(zefira.email);
  expect(others).toEqual([]);
  expect(email.from).toBe(sender);
  expect(email.subject).toBe(promised[0]);
  // The page has made up the address of the link, and nothing else.
  const [why, link] = promised[2].split('https:');
  expect(link).toBe('//…/m#…');
  expect(email.text.trim()).toMatch(
    new RegExp(
      `^${[promised[0], promised[1], why].map(escaped).join('\n\n')}https?://\\S+/m#\\S+$`,
    ),
  );

  const requests: string[] = [];
  otherDevice.on('request', (request) => {
    requests.push(`${request.url()} ${JSON.stringify(request.headers())}`);
  });
  await otherDevice.goto(address);
  await expect(
    otherDevice.getByRole('heading', { name: `Mesaje de la ${shop.name}` }),
  ).toBeVisible();
  const shown = otherDevice.locator('body');
  for (const secret of ['Zefira', PHONE, 'CJ 01 LUA', 'CJ01LUA', shop.owner.fullName]) {
    await expect(shown).not.toContainText(secret);
  }
  await page.goto(`/customers/${zefira.customerId}`);
  const main = page.getByRole('main');
  await expect(main).toContainText('Email despre mașină, din');
  await expect(main).toContainText(/ITP, .*Email trimis pe .*@example\.test/s);

  await otherDevice.getByRole('button', { name: 'Nu mai vreau mesaje' }).click();
  await expect(shown).toContainText(`Gata. Nu mai primești mesaje de la ${shop.name}.`);
  await expect(shown).toContainText('Dacă te răzgândești, spune-le la 0264 555 018.');
  expect(await tracesOf(otherDevice)).not.toContain(token);
  expect(requests.filter((request) => request.includes(token))).toEqual([]);

  // Something else is due for both now, and only the one who still wants to know hears of it.
  const vehicle = await records.send('GET', `/vehicles/${zefira.vehicleId}`);
  const { version } = (await vehicle.json()) as { version: number };
  await records.send('PUT', `/vehicles/${zefira.vehicleId}`, {
    ...{ licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan', version },
    ...{ inspectionExpiresOn: dayIn(6), insuranceExpiresOn: dayIn(6) },
  });
  const ana = await addCustomer(records, 'CJ 02 LUA', { insuranceExpiresOn: dayIn(6) });
  await mailbox.nextLinkTo(ana.email);
  expect(await mailbox.allTo(zefira.email)).toHaveLength(1);

  await page.reload();
  await expect(main).toContainText('A oprit mesajele pe');
  await main.getByRole('link', { name: 'CJ 01 LUA' }).first().click();
  await expect(page.getByRole('heading', { name: 'Fișa mașinii' })).toBeVisible();
  await openFromMenu(page, 'De sunat');
  await expect(main.getByText('CJ 01 LUA')).toBeVisible();
  await expect(main.getByText('CJ 02 LUA')).toBeHidden();
  await main.getByRole('radio', { name: 'Toate' }).check();
  await expect(main.getByText('CJ 02 LUA')).toBeVisible();
  await expect(main).toContainText(/Clientul știe, email pe /);
});

test('says after booking what the customer hears, and before cancelling', async ({
  page,
  shop,
  records,
}) => {
  await givePhone(records, shop.name);
  const { version, openingHours } = (await (
    await records.send('GET', '/shop/settings')
  ).json()) as {
    version: number;
    openingHours: object[];
  };
  await records.send('PUT', '/shop/settings', { version, openingHours, notices: ['APPOINTMENT'] });
  const zefira = await addCustomer(records, 'CJ 01 LUA');
  await signIn(page, shop.owner);
  await page.goto(
    `/appointments/new?vehicleId=${zefira.vehicleId}&day=${dayIn(3)}&startTime=10:00`,
  );
  await page.getByRole('button', { name: 'Salvează programarea' }).click();

  const main = page.getByRole('main');
  await expect(main).toContainText('Clientul primește un email în câteva minute.');
  await page.getByRole('link', { name: 'Zefira Țurcanu' }).click();
  await page.getByRole('link', { name: 'Modifică clientul' }).click();
  await page.getByRole('checkbox', { name: 'Email despre mașină' }).uncheck();
  await page.getByRole('button', { name: 'Salvează clientul' }).click();
  await expect(main).toContainText('Nimic încă');
  await expect(main).toContainText(/Programare, .*Pleacă în câteva minute\./s);

  await page.goto('/calendar?day=' + dayIn(3));
  await main
    .getByRole('link', { name: /CJ 01 LUA/ })
    .first()
    .click();
  await expect(main).toContainText('Clientul nu primește mesaje: nu și-a dat acordul. Sună-l.');
  const cancel = page.getByRole('button', { name: 'Anulează', exact: true });
  await page.getByRole('button', { name: 'Mai multe acțiuni' }).or(cancel).click();
  const inMenu = page.getByRole('dialog').getByRole('button', { name: 'Anulează' });
  const question = page.getByRole('alertdialog');
  await expect(inMenu.or(question)).toBeVisible();
  if (await inMenu.isVisible()) {
    await inMenu.click();
  }
  await expect(question).toContainText(
    'Clientul nu a primit niciun mesaj despre programare, așa că nu îi scriem nici despre anulare.',
  );
});

test('notes a call after five seconds, takes it back, and keeps it when the page is closed', async ({
  page,
  shop,
  records,
}) => {
  const one = await addCustomer(records, 'CJ 01 LUA', { inspectionExpiresOn: dayIn(3) });
  const two = await addCustomer(records, 'CJ 02 LUA', { inspectionExpiresOn: dayIn(4) });
  const { vehicleId } = await addCustomer(records, 'CJ 03 LUA', { inspectionExpiresOn: dayIn(5) });
  const toCall = async () => {
    const list = await records.send('GET', '/reminders?told=false');
    const { items } = (await list.json()) as { items: { vehicle: { id: string } }[] };
    return items.map(({ vehicle }) => vehicle.id);
  };
  await signIn(page, shop.owner);
  await openFromMenu(page, 'De sunat');
  const main = page.getByRole('main');
  const talked = (plate: string) =>
    main.getByRole('button', { name: `Am vorbit cu clientul, ${plate}` });

  await talked('CJ 01 LUA').click();
  await talked('CJ 02 LUA').click();
  await main.getByRole('button', { name: 'Anulează, CJ 02 LUA' }).click();
  await expect(main.getByText('CJ 01 LUA')).toBeHidden({ timeout: 10_000 });
  await expect(talked('CJ 02 LUA')).toBeVisible();
  expect(await toCall()).toEqual([two.vehicleId, vehicleId]);

  // Somebody presses, and is gone before the five seconds are over.
  await talked('CJ 03 LUA').click();
  await expect(main.getByText('Notat că ai vorbit.')).toBeVisible();
  await page.close({ runBeforeUnload: true });
  await expect.poll(toCall).toEqual([two.vehicleId]);

  const log = await records.send('GET', `/messages?customerId=${one.customerId}`);
  expect(await log.json()).toMatchObject({
    items: [{ kind: 'INSPECTION', channel: 'PHONE', by: { fullName: shop.owner.fullName } }],
  });
});

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
