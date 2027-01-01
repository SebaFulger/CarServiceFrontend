import { randomInt, randomUUID } from 'node:crypto';
import { Page } from '@playwright/test';
import { Records } from './support/records';
import { choose, open, openFromMenu, signIn } from './support/steps';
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

async function switchOn(records: Records, notices: readonly string[]): Promise<void> {
  const settings = await records.send('GET', '/shop/settings');
  const { version, openingHours } = (await settings.json()) as {
    version: number;
    openingHours: object[];
  };
  await records.send('PUT', '/shop/settings', { version, openingHours, notices });
}

/** What is shown about a made-up car, for the one of a test. */
function ofCar(text: string): string {
  return text.trim().replace('B123ABC', 'CJ01LUA');
}

/** The one in the settings leads nowhere. */
function withoutToken(text: string): string {
  return text.trim().replace(/\/m#[\w-]{22}/g, '/m#');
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
  await open(page, '/shop/settings');
  await expect(page.getByRole('checkbox', { name: 'ITP' })).toBeDisabled();
  await givePhone(records, shop.name);
  await page.reload();

  const messages = page.getByRole('group', { name: 'Mesaje către clienți' });
  for (const box of await messages.getByRole('checkbox').all()) {
    await expect(box).not.toBeChecked();
  }
  await messages.getByText('Vezi un email întreg').click();
  const promised = ofCar(await messages.locator('.mail').innerText());
  const [sender, , subject] = await messages.locator('dd').allTextContents();
  await messages.getByRole('checkbox', { name: 'ITP' }).check();
  await messages.getByRole('checkbox', { name: 'RCA' }).check();
  await page.getByRole('button', { name: 'Salvează setările' }).click();
  await expect(page.getByText('Setările au fost salvate.')).toBeVisible();

  const address = await mailbox.nextLinkTo(zefira.email);
  const token = address.split('#')[1];
  const [email, ...others] = await mailbox.allTo(zefira.email);
  expect(others).toEqual([]);
  expect([email.from, email.subject]).toEqual([sender, ofCar(subject)]);
  expect(withoutToken(email.text)).toBe(withoutToken(promised));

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
  await open(page, `/customers/${zefira.customerId}`);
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
  await open(page, '/shop/settings');
  const messages = page.getByRole('group', { name: 'Mesaje către clienți' });
  await expect(messages).toContainText('Cu un astfel de număr nu pleacă niciun mesaj.');
  await expect(messages.getByRole('checkbox', { name: 'ITP' })).toBeDisabled();
  await givePhone(records, 'Atelier Țurcanu');
  await page.reload();
  await expect(messages).toContainText(/0 din 10 SMS-uri până pe /);
  await messages.getByLabel('Cum arată ca SMS, ITP').click();
  const promised = ofCar(await messages.getByText(/^Atelier Turcanu: ITP/).innerText());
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
  expect(withoutToken(sms.text)).toBe(withoutToken(promised));

  await open(page, '/shop/settings');
  await expect(messages).toContainText(/1 din 10 SMS-uri până pe /);
  const main = page.getByRole('main');
  await open(page, `/vehicles/${zefira.vehicleId}`);
  await expect(main).toContainText(/ITP.*Clientul știe, SMS pe /s);
  await open(page, `/customers/${zefira.customerId}`);
  await expect(main).toContainText(new RegExp(`SMS trimis pe .*${escaped(number)}`, 's'));
  await open(page, `/customers/${ana.customerId}`);
  await expect(main).toContainText('iar numărul nu este de mobil din România.');
  // It may have been planned after the other one, and a page that is open does not ask again.
  await expect(async () => {
    await open(page, `/customers/${ana.customerId}`);
    await expect(main).toContainText(/Numărul nu primește SMS-uri\. .*0264 555 019/s);
  }).toPass({ timeout: 30_000 });

  await otherDevice.goto(link);
  await otherDevice.getByRole('button', { name: 'Nu mai vreau mesaje' }).click();
  await expect(otherDevice.locator('body')).toContainText('Gata. Nu mai primești mesaje');
  await open(page, `/customers/${zefira.customerId}`);
  await expect(main).toContainText('A oprit mesajele pe');
  expect(await mailbox.allTo(zefira.email)).toEqual([]);
});

test('asks again for a consent when its address changes', async ({ page, shop, records }) => {
  const { customerId } = await addCustomer(records, 'CJ 01 LUA', {}, { smsConsent: true });
  await signIn(page, shop.owner);
  await open(page, `/customers/${customerId}/edit`);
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
  await switchOn(records, ['APPOINTMENT']);
  const zefira = await addCustomer(records, 'CJ 01 LUA');
  await signIn(page, shop.owner);
  await open(
    page,
    `/appointments/new?vehicleId=${zefira.vehicleId}&day=${dayIn(3)}&startTime=10:00`,
  );
  await page.getByRole('button', { name: 'Salvează programarea' }).click();

  const main = page.getByRole('main');
  await expect(main).toContainText('Clientul primește un email în câteva minute.');
  const appointment = page.url();
  await open(page, `/customers/${zefira.customerId}/edit`);
  await page.getByRole('checkbox', { name: 'Email despre mașină' }).uncheck();
  await page.getByRole('button', { name: 'Salvează clientul' }).click();
  await expect(main).toContainText('Nimic încă');
  await expect(main).toContainText(/Programare, .*Pleacă în câteva minute\./s);

  await open(page, appointment);
  await expect(page.getByRole('heading', { name: 'Programare', exact: true })).toBeVisible();
  await expect(main).toContainText('Clientul nu primește mesaje: nu și-a dat acordul. Sună-l.');
  await choose(page, 'Anulează');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('Clientul nu primește mesaje: nu și-a dat acordul. Sună-l.');
});

test('says what a customer counts on when their appointment is moved, given to another one and cancelled', async ({
  page,
  mailbox,
  shop,
  records,
}) => {
  await givePhone(records, shop.name);
  const zefira = await addCustomer(records, 'CJ 01 LUA');
  const ana = await addCustomer(
    records,
    'CJ 02 LUA',
    {},
    { name: 'Ana Pop', phone: '0722 555 018' },
  );
  const appointment = await records.add('appointments', {
    ...{ day: dayIn(1), startTime: '10:00', endTime: '11:00', status: 'CONFIRMED' },
    vehicleId: zefira.vehicleId,
  });
  // Nobody has heard of the one for tomorrow, so the reminder leaves at once, and not five minutes after the change.
  await switchOn(records, ['APPOINTMENT']);
  await mailbox.nextLinkTo(zefira.email);
  await signIn(page, shop.owner);
  const main = page.getByRole('main');
  const told = main.locator('app-appointment-messages');
  await open(page, `/appointments/${appointment}`);
  await expect(told).toContainText(/Email trimis pe .*@example\.test/s);
  await expect(told).not.toContainText('Sună');

  // Moved: they will hear of it, and count on the old time until then.
  await open(page, `/appointments/${appointment}/edit`);
  await page.getByLabel('De la').fill('12:00');
  await page.getByLabel('Până la').fill('13:00');
  await page.getByRole('button', { name: 'Salvează programarea' }).click();
  await expect(told).toContainText(/Clientul știe de programarea din .*, ora 10:00\./);
  await expect(told).toContainText('Clientul primește un email în câteva minute.');
  await choose(page, 'Anulează');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText(
    'Clientul primește un email în câteva minute că s-a anulat.',
  );
  await question.getByRole('button', { name: 'Păstreaz-o' }).click();

  // The wrong car: nobody writes to Zefira that it is not hers any more.
  const { version } = (await (
    await records.send('GET', `/appointments/${appointment}`)
  ).json()) as {
    version: number;
  };
  await records.send('PUT', `/appointments/${appointment}`, {
    ...{ day: dayIn(1), startTime: '12:00', endTime: '13:00', status: 'CONFIRMED', version },
    vehicleId: ana.vehicleId,
  });
  await open(page, `/appointments/${appointment}`);
  await expect(told).toContainText(
    /Zefira Țurcanu știe de programarea din .*\. Sună și spune-i că nu mai este valabilă\. ?0744 123 456/s,
  );
  await expect(told).not.toContainText('@example.test');

  await choose(page, 'Anulează');
  await question.getByRole('button', { name: 'Anulează programarea' }).click();
  await expect(main).toContainText('Anulată');
  await expect(told).toContainText('Zefira Țurcanu știe de programarea din');
});

test('tells to call when a message would come too late', async ({
  page,
  mailbox,
  shop,
  records,
}) => {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', {
    ...{ timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' },
  })
    .format(Date.now() + 4 * 60_000)
    .split(':');
  test.skip(hour === '00' || hour === '23', 'An appointment ends on the day on which it begins');
  await givePhone(records, shop.name);
  await switchOn(records, ['APPOINTMENT']);
  const zefira = await addCustomer(records, 'CJ 01 LUA');
  const appointment = await records.add('appointments', {
    ...{ day: dayIn(0), startTime: `${hour}:${minute}`, endTime: '23:59', status: 'CONFIRMED' },
    vehicleId: zefira.vehicleId,
  });
  await mailbox.nextLinkTo(zefira.email);
  await signIn(page, shop.owner);
  await open(page, `/appointments/${appointment}`);
  const main = page.getByRole('main');
  await expect(main).toContainText(/Email trimis pe /);
  await choose(page, 'Anulează');
  const question = page.getByRole('alertdialog');
  await expect(question).toContainText('Un mesaj ar ajunge prea târziu. Sună clientul.');
  await question.getByRole('button', { name: 'Anulează programarea' }).click();
  await expect(main).toContainText(`Clientul știe de programarea din`);
  await expect(main).toContainText('Clientul nu a primit niciun mesaj că s-a anulat. Sună-l.');
});

test('says on the pages of a car and of a customer what follows, and why nothing does', async ({
  page,
  otherDevice,
  mailbox,
  shop,
  records,
}) => {
  await givePhone(records, shop.name);
  await switchOn(records, ['INSPECTION']);
  const papers = { inspectionExpiresOn: dayIn(40), insuranceExpiresOn: dayIn(40) };
  const zefira = await addCustomer(records, 'CJ 01 LUA', papers);
  // The same person, noted twice.
  const again = await addCustomer(records, 'CJ 02 LUA', {}, { email: zefira.email });
  const silent = await addCustomer(records, 'CJ 03 LUA', papers, { emailConsent: false });
  await signIn(page, shop.owner);
  const main = page.getByRole('main');
  const coming = main.locator('app-upcoming-work');
  const line = (name: string) => coming.locator('dl > div').filter({ hasText: name });

  await open(page, `/vehicles/${zefira.vehicleId}`);
  await expect(line('ITP')).toContainText(/Clientul află pe .*, prin email\./);
  await expect(line('RCA')).not.toContainText('Clientul');
  await open(page, `/vehicles/${silent.vehicleId}`);
  await expect(line('ITP')).toBeVisible();
  await expect(coming).not.toContainText('Clientul');

  // Something is due, and they say no to all of it with the link.
  const due = { inspectionExpiresOn: dayIn(20) };
  await records.add('vehicles', {
    ...{
      licensePlate: 'CJ 04 LUA',
      brand: 'Dacia',
      model: 'Duster',
      customerId: zefira.customerId,
    },
    ...due,
  });
  await otherDevice.goto(await mailbox.nextLinkTo(zefira.email));
  await otherDevice.getByRole('button', { name: 'Nu mai vreau mesaje' }).click();
  await expect(otherDevice.locator('body')).toContainText('Gata. Nu mai primești mesaje');

  await open(page, `/customers/${again.customerId}`);
  await expect(main).toContainText('A oprit mesajele pe');
  await open(page, `/customers/${again.customerId}/edit`);
  await page.getByRole('checkbox', { name: 'Email despre mașină' }).check();
  await page.getByRole('button', { name: 'Salvează clientul' }).click();
  await expect(main).toContainText(
    /Cineva cu aceeași adresă a oprit mesajele pe .*\. Lasă acordul/,
  );

  await switchOn(records, []);
  await open(page, `/customers/${again.customerId}`);
  await expect(main).toContainText('Nu primește mesaje: service-ul nu trimite acum niciunul.');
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
