import { expectAccessible } from './support/accessibility';
import { expect, test } from './support/test';

test.describe.configure({ timeout: 120_000 });

for (const { locale, ...words } of [
  { locale: 'ro-RO', password: 'Parolă', signIn: 'Intră în cont', save: 'Salvează programarea' },
  { locale: 'en-GB', password: 'Password', signIn: 'Sign in', save: 'Save the appointment' },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('the calendar and its forms have no barriers', async ({ page, shop, records }) => {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
      const mechanicId = await records.ownerId();
      const vehicleId = await records.add('vehicles', {
        licensePlate: 'CJ 01 LUA',
        brand: 'Dacia',
        model: 'Logan',
      });
      const hour = { day: today, startTime: '10:00', endTime: '11:00', mechanicId };
      const booked = await records.add('appointments', {
        ...hour,
        status: 'CONFIRMED',
        vehicleId,
        notes: 'Zgomot la frână',
      });
      const asked = await records.add('appointments', {
        ...hour,
        status: 'REQUESTED',
        contactName: 'Asociația de Proprietari Bloc C14 Scara B Strada Fabricii nr',
      });
      await records.add('appointments', { ...hour, status: 'CANCELLED', vehicleId });
      await records.add('time-off', { fromDay: today, toDay: today, notes: 'Inventar' });

      await page.goto('/sign-in');
      await page.getByRole('textbox', { name: 'Email' }).fill(shop.owner.email);
      await page.getByLabel(words.password, { exact: true }).fill(shop.owner.password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page).toHaveURL('/vehicles');
      const main = page.getByRole('main');
      const plate = main.getByText('CJ 01 LUA').first();
      for (const [address, content] of [
        ['/calendar', plate],
        ['/calendar?view=week', plate],
        ['/calendar?view=month', main.getByRole('table')],
        [`/appointments/${booked}`, plate],
        [`/appointments/${asked}`, main.getByText('Asociația de Proprietari')],
        [`/appointments/${booked}/edit`, main.getByRole('textbox').first()],
        ['/time-off/new', main.getByRole('textbox').first()],
        ['/shop/settings', main.getByRole('checkbox').first()],
        [
          `/vehicles/${vehicleId}/service-records/new?appointmentId=${booked}`,
          main.getByText('Zgomot la frână'),
        ],
      ] as const) {
        await page.goto(address);
        await expect(content).toBeVisible();
        await expectAccessible(page);
      }

      await page.goto('/appointments/new');
      await page.getByRole('button', { name: words.save }).click();
      await expect(page.locator('[aria-invalid=true]').first()).toBeFocused();
      await expectAccessible(page);
    });
  });
}
