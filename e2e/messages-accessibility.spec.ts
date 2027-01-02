import { randomUUID } from 'node:crypto';
import { expectAccessible } from './support/accessibility';
import { expect, test } from './support/test';

test.describe.configure({ timeout: 120_000 });

for (const { locale, ...words } of [
  {
    ...{ locale: 'ro-RO', language: 'RO', password: 'Parolă', signIn: 'Intră în cont' },
    ...{
      whole: /Vezi un email întreg|Cum arată ca SMS/,
      stop: 'Nu mai vreau mesaje',
      done: /^Gata\./,
    },
    ...{ talked: /^Am vorbit cu clientul/, undo: /^Anulează, /, start: 'De aici începi' },
  },
  {
    ...{ locale: 'en-GB', language: 'EN', password: 'Password', signIn: 'Sign in' },
    ...{
      whole: /See a whole email|How it looks as an SMS/,
      stop: 'No more messages',
      done: /^Done\./,
    },
    ...{ talked: /^I spoke to the customer/, undo: /^Undo, /, start: 'Start here' },
  },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('messages to customers have no barriers', async ({
      page,
      otherDevice,
      mailbox,
      shop,
      records,
    }) => {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
      await page.goto('/sign-in');
      await page.getByRole('textbox', { name: 'Email' }).fill(shop.owner.email);
      await page.getByLabel(words.password, { exact: true }).fill(shop.owner.password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page.getByRole('heading', { name: words.start })).toBeVisible();
      const main = page.getByRole('main');
      await page.goto('/shop/settings');
      // One of each kind as an SMS, and a whole email.
      await expect(main.getByText(words.whole)).toHaveCount(6);
      for (const example of await main.getByText(words.whole).all()) {
        await example.click();
      }
      await expectAccessible(page);

      const { version } = (await (await records.send('GET', '/shop')).json()) as {
        version: number;
      };
      await records.send('PUT', '/shop', {
        ...{ name: shop.name, phone: '0264 555 018', currency: 'RON' },
        ...{ language: words.language, version },
      });
      const settings = await records.send('GET', '/shop/settings');
      const known = (await settings.json()) as { version: number; openingHours: object[] };
      await records.send('PUT', '/shop/settings', {
        ...{ version: known.version, openingHours: known.openingHours },
        notices: ['APPOINTMENT', 'INSPECTION', 'INSURANCE', 'ROAD_TAX', 'MAINTENANCE'],
      });
      const email = `${randomUUID()}@example.test`;
      // To a landline goes no SMS, and the pages say so.
      const consents = { emailConsent: true, smsConsent: true, marketingConsent: false };
      const customerId = await records.add('customers', {
        ...{ name: 'Ana Pop', phone: '0264 555 019', email, preferredChannel: 'SMS' },
        ...consents,
      });
      const car = { licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' };
      const vehicleId = await records.add('vehicles', {
        ...{ ...car, customerId },
        inspectionExpiresOn: day,
      });
      const appointmentId = await records.add('appointments', {
        ...{ day: `${Number(day.slice(0, 4)) + 1}${day.slice(4, 8)}15`, vehicleId },
        ...{ startTime: '10:00', endTime: '11:00', status: 'CONFIRMED' },
      });
      const link = await mailbox.nextLinkTo(email);

      for (const address of [
        '/shop/settings',
        `/customers/${customerId}`,
        `/appointments/${appointmentId}`,
        `/vehicles/${vehicleId}`,
        '/due?show=all',
      ]) {
        await page.goto(address);
        await expect(
          main.locator('.kinds, app-message-rows li, .outlook p, .note, .told').first(),
        ).toBeVisible();
        await expectAccessible(page);
      }

      await otherDevice.goto(link);
      const stop = otherDevice.getByRole('button', { name: words.stop });
      await expect(stop).toBeVisible();
      await expectAccessible(otherDevice);
      await stop.click();
      await expect(otherDevice.getByText(words.done)).toBeVisible();
      await expectAccessible(otherDevice);

      await page.goto(`/customers/${customerId}/edit`);
      await expect(main.locator('.stopped')).toBeVisible();
      await expectAccessible(page);
      await records.add('vehicles', {
        ...{ ...car, licensePlate: 'CJ 02 LUA', customerId },
        insuranceExpiresOn: day,
      });
      await page.goto('/due');
      await main.getByRole('button', { name: words.talked }).click();
      await expect(main.getByRole('button', { name: words.undo })).toBeVisible();
      await expectAccessible(page);
    });
  });
}
