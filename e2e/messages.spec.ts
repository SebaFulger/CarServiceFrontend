import { randomInt, randomUUID } from 'node:crypto';
import { Page } from '@playwright/test';
import { Records } from './support/records';
import { choose, openFromMenu, signIn } from './support/steps';
import { expect, test } from './support/test';

const PHONE = '0744 123 456';

/** On the calendar of the shop, whatever the machine of the test thinks. */
function dayIn(days: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
  return new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
}

/** A customer who has agreed to emails, unless something else is said, and one car of theirs. */
async function addCustomer(
  records: Records,
  licensePlate: string,
  papers: object = {},
  ways: object = {},
) {
  const email = `${randomUUID()}@example.test`;
  const consents = { emailConsent: true, smsConsent: false, marketingConsent: false };
  const customer = { name: 'Zefira Țurcanu', phone: PHONE, email, ...consents, ...ways };
  const customerId = await records.add('customers', customer);
  const car = { licensePlate, brand: 'Dacia', model: 'Logan', customerId, ...papers };
  return { customerId, email, car, vehicleId: await records.add('vehicles', car) };
}

async function givePhone(records: Records, name: string, phone = '0264 555 018'): Promise<void> {
  const shop = (await (await records.send('GET', '/shop')).json()) as { version: number };
  await records.send('PUT', '/shop', {
    ...{ name, phone, currency: 'RON', language: 'RO', version: shop.version },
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
  await expect(page.getByRole('heading', { name: 'Fișa clientului' })).toBeVisible();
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
  await expect(page.getByRole('heading', { name: 'Fișa clientului' })).toBeVisible();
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

test('sends an SMS to whoever prefers that, counts it, and none to a landline', async ({
  page,
  otherDevice,
  mailbox,
  shop,
  records,
}) => {
  await givePhone(records, 'Atelier Țurcanu', '0900 123 456');
  await signIn(page, shop.owner);
  await page.goto('/shop/settings');
  const messages = page.getByRole('group', { name: 'Mesaje către clienți' });
  await expect(messages).toContainText('Cu un astfel de număr nu pleacă niciun mesaj.');
  await expect(messages.getByRole('checkbox', { name: 'ITP' })).toBeDisabled();
  await givePhone(records, 'Atelier Țurcanu');
  await page.reload();
  await expect(messages).toContainText('0 din 100 SMS-uri luna aceasta.');
  await messages.getByRole('checkbox', { name: 'ITP' }).check();
  await page.getByRole('button', { name: 'Salvează setările' }).click();
  await expect(page.getByText('Setările au fost salvate.')).toBeVisible();

  const digits = String(randomInt(1e7, 1e8));
  const number = `+407${digits}`;
  const day = dayIn(30);
  const zefira = await addCustomer(
    records,
    'CJ 01 LUA',
    { inspectionExpiresOn: day },
    {
      ...{ phone: `07${digits.slice(0, 2)} ${digits.slice(2, 5)}.${digits.slice(5)}` },
      ...{ smsConsent: true, preferredChannel: 'SMS' },
    },
  );
  const onlySms = { phone: '0264 555 019', emailConsent: false, smsConsent: true };
  const ana = await addCustomer(records, 'CJ 02 LUA', { inspectionExpiresOn: day }, onlySms);

  // The stack has no provider, and an SMS arrives as an email.
  const inbox = `${number.slice(1)}@sms.invalid`;
  const link = await mailbox.nextLinkTo(inbox);
  const [sms, ...others] = await mailbox.allTo(inbox);
  expect(others).toEqual([]);
  const written = day.split('-').reverse().join('.');
  expect(sms.text.trim().replace(/https?:\S+$/, '')).toBe(
    `Atelier Turcanu: ITP-ul masinii CJ01LUA expira pe ${written}. Tel 0264555018. Stop: `,
  );

  await page.goto('/shop/settings');
  await expect(messages).toContainText('1 din 100 SMS-uri luna aceasta.');
  const main = page.getByRole('main');
  await page.goto(`/vehicles/${zefira.vehicleId}`);
  await expect(main).toContainText(/ITP.*Clientul știe, SMS pe /s);
  await page.goto(`/customers/${zefira.customerId}`);
  await expect(main).toContainText(new RegExp(`SMS trimis pe .*${escaped(number)}`, 's'));
  await page.goto(`/customers/${ana.customerId}`);
  await expect(main).toContainText('SMS-urile ajung doar la numere de mobil din România');
  await expect(main).toContainText(/Numărul nu primește SMS-uri\. .*0264 555 019/s);

  await otherDevice.goto(link);
  await otherDevice.getByRole('button', { name: 'Nu mai vreau mesaje' }).click();
  await expect(otherDevice.locator('body')).toContainText('Gata. Nu mai primești mesaje');
  await page.goto(`/customers/${zefira.customerId}`);
  await expect(main).toContainText('A oprit mesajele pe');
  expect(await mailbox.allTo(zefira.email)).toEqual([]);
});

test('asks again for a consent when its address changes', async ({ page, shop, records }) => {
  const { customerId } = await addCustomer(records, 'CJ 01 LUA', {}, { smsConsent: true });
  await signIn(page, shop.owner);
  await page.goto(`/customers/${customerId}/edit`);
  const sms = page.getByRole('checkbox', { name: 'SMS despre mașină' });
  const phone = page.getByRole('textbox', { name: 'Telefon' });
  await phone.fill('+40 744.123.456');
  await phone.press('Tab');
  await expect(sms).toBeChecked();
  await phone.fill('0755 111 222');
  await phone.press('Tab');
  await expect(sms).not.toBeChecked();
  await expect(page.getByText(/^Telefonul s-a schimbat/)).toBeVisible();
  await page.getByRole('button', { name: 'Salvează clientul' }).click();

  const main = page.getByRole('main');
  await expect(main).toContainText('0755 111 222');
  await expect(main).toContainText('Email despre mașină, din');
  await expect(main).not.toContainText('SMS despre mașină');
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
  const appointment = page.url();
  await page.goto(`/customers/${zefira.customerId}/edit`);
  await page.getByRole('checkbox', { name: 'Email despre mașină' }).uncheck();
  await page.getByRole('button', { name: 'Salvează clientul' }).click();
  await expect(main).toContainText('Nimic încă');
  await expect(main).toContainText(/Programare, .*Pleacă în câteva minute\./s);

  await page.goto(appointment);
  await expect(page.getByRole('heading', { name: 'Programare', exact: true })).toBeVisible();
  await expect(main).toContainText('Clientul nu primește mesaje: nu și-a dat acordul. Sună-l.');
  await choose(page, 'Anulează');
  const question = page.getByRole('alertdialog');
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
