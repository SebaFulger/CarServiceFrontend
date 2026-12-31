import { open, openFromMenu, signIn } from './support/steps';
import { expect, test } from './support/test';

const CAR = { licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' };

/** Each on the calendar of the shop, whatever the machine of the test thinks. */
function dayIn(days: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
  return new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
}

test('takes on an appointment in the morning, begins the job and finds it again among the open ones', async ({
  page,
  mechanic,
  records,
}) => {
  const vehicleId = await records.add('vehicles', CAR);
  await records.add('appointments', {
    day: dayIn(0),
    startTime: '10:00',
    endTime: '11:00',
    status: 'CONFIRMED',
    vehicleId,
    notes: 'Zgomot la frână',
  });
  await signIn(page, mechanic);
  await expect(page.getByText('Nicio programare azi.')).toBeVisible();

  await page.getByRole('button', { name: 'O iau eu, ora 10:00' }).click();
  await expect(page.getByRole('heading', { name: 'Fără mecanic' })).toBeHidden();
  await page.getByRole('link', { name: 'Începe lucrarea' }).click();
  await page.getByLabel('Kilometraj').fill('142380');
  await page.getByLabel('Ce s-a lucrat').fill('Plăcuțe față');
  await page.getByRole('button', { name: 'Salvează lucrarea' }).click();
  await expect(page.getByRole('heading', { name: 'Lucrare', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Înapoi la Azi' }).click();
  const work = page.getByRole('main').getByRole('link', { name: /Plăcuțe față/ });
  await expect(work).toBeVisible();
  await expect(page.getByRole('link', { name: 'Începe lucrarea' })).toBeHidden();
  await expect(page.getByText('În service')).toBeVisible();
});

test('shows an owner who comes, whom to call and what the month has brought, to the last ban', async ({
  page,
  shop,
  records,
}) => {
  const customerId = await records.add('customers', { name: 'Ana Pop', phone: '0744 123 456' });
  const vehicleId = await records.add('vehicles', {
    ...CAR,
    customerId,
    inspectionExpiresOn: dayIn(5),
  });
  const line = (unitPrice: number) => ({
    lines: [{ kind: 'PART', description: 'Ulei', quantity: 1, unitPrice }],
    serviceDate: dayIn(0),
  });
  await records.addWork(vehicleId, line(0.1));
  await records.addWork(vehicleId, line(0.2));
  await records.addWork(vehicleId, { ...line(12_345_678.9), status: 'IN_PROGRESS' });
  await signIn(page, shop.owner);

  const main = page.getByRole('main');
  await expect(main).toContainText(/Luna aceasta: 2 lucrări terminate, 0,30\slei\./);
  await expect(main.getByRole('link', { name: '0744 123 456' })).toHaveAttribute(
    'href',
    'tel:0744123456',
  );
  await main.getByRole('link', { name: 'Vezi raportul' }).click();
  await expect(page.getByRole('heading', { name: 'Rapoarte' })).toBeVisible();
  await expect(main).toContainText(/2 lucrări terminate, 0,30\slei/);
  await expect(main.getByRole('row', { name: /Ana Pop 2 0,30\slei/ })).toBeVisible();
  await expect(main.getByText('2 lucrări nu au tip.')).toBeVisible();

  await page.getByRole('radio', { name: 'Ultimele 12 luni' }).check();
  await expect(main.getByRole('table', { name: 'Pe luni' }).getByRole('row')).toHaveCount(13);
  await main.getByRole('link', { name: 'Ana Pop' }).click();
  await page.getByRole('link', { name: 'Înapoi la Rapoarte' }).click();
  await expect(page).toHaveURL('/reports?period=year');
});

test('calls a customer about a paper that runs out, and books the car', async ({
  page,
  shop,
  records,
}) => {
  const customerId = await records.add('customers', { name: 'Ana Pop', phone: '0744 123 456' });
  await records.add('vehicles', { ...CAR, customerId, inspectionExpiresOn: dayIn(-3) });
  await records.add('vehicles', {
    ...{ ...CAR, licensePlate: 'CJ 02 LUA' },
    ...{ customerId, inspectionExpiresOn: dayIn(200) },
  });
  await signIn(page, shop.owner);
  await openFromMenu(page, 'De sunat');

  const main = page.getByRole('main');
  await expect(main.getByText('a expirat pe')).toBeVisible();
  await expect(main.getByText('CJ 02 LUA')).toBeHidden();
  await main.getByRole('link', { name: 'Programează CJ 01 LUA' }).click();
  await page.getByLabel('Ziua').fill(dayIn(1));
  await page.getByLabel('De la').fill('09:00');
  await page.getByRole('button', { name: 'Salvează programarea' }).click();
  await expect(page.getByRole('heading', { name: 'Programare', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Înapoi la De sunat' }).click();

  // The page of the car says when it comes.
  await main
    .getByRole('link', { name: /CJ 01 LUA/ })
    .first()
    .click();
  await expect(main.getByRole('link', { name: /, ora 09:00$/ })).toBeVisible();
});

test('leads a new shop to its hours and its first car', async ({ page, shop }) => {
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Pune programul service-ului' }).click();
  await page.getByRole('button', { name: 'Salvează programul' }).click();
  await expect(page).toHaveURL('/today');
  await expect(page.getByRole('link', { name: 'Pune programul service-ului' })).toBeHidden();
  await expect(page.getByRole('link', { name: 'Adaugă prima mașină' })).toBeVisible();
});

test('shows a mechanic neither the report nor its numbers', async ({ page, mechanic, records }) => {
  await records.addWork(await records.add('vehicles', CAR), { serviceDate: dayIn(0) });
  await signIn(page, mechanic);
  await expect(page.getByRole('heading', { name: 'Programările mele' })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/Luna aceasta|lei/);

  await open(page, '/reports');
  await expect(page.getByRole('heading', { name: 'Nu ai acces aici' })).toBeVisible();
});
