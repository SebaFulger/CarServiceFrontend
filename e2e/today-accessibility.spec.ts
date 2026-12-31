import { expectAccessible } from './support/accessibility';
import { expect, test } from './support/test';

test.describe.configure({ timeout: 120_000 });

for (const { locale, ...words } of [
  { locale: 'ro-RO', password: 'Parolă', signIn: 'Intră în cont', start: 'De aici începi' },
  { locale: 'en-GB', password: 'Password', signIn: 'Sign in', start: 'Start here' },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('the day, the calls and the report have no barriers', async ({ page, shop, records }) => {
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
      await page.goto('/sign-in');
      await page.getByRole('textbox', { name: 'Email' }).fill(shop.owner.email);
      await page.getByLabel(words.password, { exact: true }).fill(shop.owner.password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page.getByRole('heading', { name: words.start })).toBeVisible();
      await expectAccessible(page);

      const customerId = await records.add('customers', { name: 'Ana Pop', phone: '0744 123 456' });
      const vehicleId = await records.add('vehicles', {
        ...{ licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' },
        ...{ customerId, inspectionExpiresOn: day },
      });
      const mechanicId = await records.ownerId();
      const hour = { day, startTime: '10:00', endTime: '11:00', vehicleId, notes: 'Zgomot' };
      await records.add('appointments', { ...hour, status: 'CONFIRMED', mechanicId });
      await records.add('appointments', { ...hour, status: 'REQUESTED' });
      await records.add('appointments', { ...hour, status: 'DONE' });
      await records.addWork(vehicleId, { serviceDate: day });
      await records.addWork(vehicleId, { serviceDate: day, status: 'DRAFT' });

      const main = page.getByRole('main');
      for (const [address, content] of [
        ['/today', main.getByText('0744 123 456')],
        ['/due', main.getByText('0744 123 456')],
        ['/reports', main.getByRole('table').first()],
        ['/reports?period=year', main.getByRole('table').first()],
        ['/reports?period=days', main.locator('input[type=date]').first()],
        [`/vehicles/${vehicleId}`, main.getByText('CJ 01 LUA').first()],
      ] as const) {
        await page.goto(address);
        await expect(content).toBeVisible();
        await expectAccessible(page);
      }
    });
  });
}
