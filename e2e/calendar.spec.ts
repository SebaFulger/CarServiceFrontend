import { Page } from '@playwright/test';
import { Records } from './support/records';
import { choose, open, signIn } from './support/steps';
import { expect, test } from './support/test';

const CAR = { licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' };

/** Each on the calendar of the shop, whatever the machine of the test thinks. */
function dayIn(days: number): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format();
  return plus(today, days);
}

function plus(day: string, days: number): string {
  return new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** The next Sunday on which the clocks change: the last one of March or of October. */
function nextChange(month: 'march' | 'october'): string {
  const end = month === 'march' ? '03-31' : '10-31';
  const lastSunday = (year: number) => {
    const last = `${year}-${end}`;
    return plus(last, -new Date(last).getUTCDay());
  };
  const year = Number(dayIn(0).slice(0, 4));
  return lastSunday(year) > dayIn(1) ? lastSunday(year) : lastSunday(year + 1);
}

async function bookStranger(page: Page, name: string, day: string, from: string): Promise<void> {
  await page.getByRole('button', { name: 'Nu știu mașina încă' }).click();
  await page.getByRole('textbox', { name: 'Numele clientului' }).fill(name);
  await page.getByLabel('Ziua').fill(day);
  await page.getByLabel('De la').fill(from);
}

const save = (page: Page) => page.getByRole('button', { name: 'Salvează programarea' }).click();

test('books a stranger on the phone, adds the car on the day and starts the job', async ({
  page,
  shop,
  records,
}) => {
  await records.add('vehicles', CAR);
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByRole('heading', { name: 'Calendar', level: 1 })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'Programează' }).click();
  await bookStranger(page, 'Radu Pop', dayIn(0), '10:00');
  await expect(page.getByLabel('Până la')).toHaveValue('11:00');
  await page.getByLabel('Mecanic').selectOption({ label: shop.owner.fullName });
  await page.getByRole('textbox', { name: /^Ce are de făcut/ }).fill('Zgomot la frână');
  await save(page);

  await expect(page.getByRole('heading', { name: '10:00–11:00' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Radu Pop');
  await expect(page.getByRole('main')).toContainText('Confirmată');

  await page.getByRole('link', { name: 'Alege mașina' }).click();
  await page.getByRole('button', { name: 'Alege mașina din listă' }).click();
  await page.getByRole('combobox', { name: 'Mașina' }).fill('lua');
  await page.getByRole('option', { name: 'CJ 01 LUA' }).click();
  await save(page);
  await expect(page.getByRole('link', { name: 'CJ 01 LUA' })).toBeVisible();

  await page.getByRole('link', { name: 'Începe lucrarea' }).click();
  await expect(page.getByText('De făcut: Zgomot la frână')).toBeVisible();
  await page.getByRole('textbox', { name: 'Kilometraj' }).fill('125000');
  await page.getByRole('textbox', { name: 'Ce s-a lucrat' }).fill('Plăcuțe față');
  await page.getByRole('button', { name: 'Salvează lucrarea' }).click();
  await expect(page.getByRole('heading', { name: 'Lucrare', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Calendar' }).click();
  await page
    .getByRole('main')
    .getByRole('link', { name: /CJ 01 LUA/ })
    .click();
  await expect(page.getByRole('main')).toContainText('În service');
  await page.getByRole('link', { name: 'Vezi lucrarea' }).click();
  await expect(page.getByRole('main')).toContainText('Plăcuțe față');
});

test('refuses the same hour twice, shows with what, and takes the next one', async ({
  page,
  shop,
}) => {
  await signIn(page, shop.owner);
  for (const [name, from] of [
    ['Radu Pop', '10:00'],
    ['Maria Ionescu', '10:30'],
  ]) {
    await open(page, '/appointments/new');
    await bookStranger(page, name, dayIn(1), from);
    await page.getByLabel('Mecanic').selectOption({ label: shop.owner.fullName });
    await save(page);
    if (name === 'Radu Pop') {
      await expect(page.getByRole('heading', { name: '10:00–11:00' })).toBeVisible();
    }
  }

  await expect(
    page.getByText(`${shop.owner.fullName} are deja o mașină la ora asta.`),
  ).toBeVisible();
  await expect(page.getByLabel('De la')).toBeFocused();
  await expect(page.getByRole('listitem').filter({ hasText: '10:00–11:00' })).toContainText(
    'Radu Pop',
  );
  await expect(page.getByRole('textbox', { name: 'Numele clientului' })).toHaveValue(
    'Maria Ionescu',
  );

  // One may begin when the other ends.
  await page.getByLabel('De la').fill('11:00');
  await save(page);
  await expect(page.getByRole('heading', { name: '11:00–12:00' })).toBeVisible();
});

test('keeps an hour free that was only asked for, until one of them is confirmed', async ({
  page,
  shop,
  records,
}) => {
  await signIn(page, shop.owner);
  const asked = async (name: string) =>
    records.add('appointments', {
      day: dayIn(1),
      startTime: '10:00',
      endTime: '11:00',
      status: 'REQUESTED',
      mechanicId: await records.ownId(),
      contactName: name,
    });
  const [first, second] = [await asked('Radu Pop'), await asked('Maria Ionescu')];
  await open(page, `/appointments/${first}`);
  await page.getByRole('button', { name: 'Confirmă' }).click();
  await expect(page.getByRole('link', { name: 'Începe lucrarea' })).toBeVisible();

  await open(page, `/appointments/${second}`);
  await page.getByRole('button', { name: 'Confirmă' }).click();
  await expect(page.getByRole('alert')).toContainText('are deja altceva la ora asta');

  await open(page, `/appointments/${first}`);
  await choose(page, 'Anulează');
  const question = page.getByRole('alertdialog');
  await question.getByRole('button', { name: 'Anulează programarea' }).click();
  await expect(page.getByRole('main')).toContainText('Anulată');
  await open(page, `/appointments/${second}`);
  await page.getByRole('button', { name: 'Confirmă' }).click();
  await expect(page.getByRole('link', { name: 'Începe lucrarea' })).toBeVisible();
});

// More would use up the requests of a minute, which all tests here share as one address.
const ROUNDS = 20;

test('gives an hour to one of two people who book it at the same moment, each time', async ({
  request,
  shop,
  mechanic,
  records,
}) => {
  const mechanicId = await records.ownId();
  const colleague = new Records(request, mechanic);
  await colleague.ownId();
  const visit = (round: number, startTime: string, endTime: string) => ({
    ...{ day: dayIn(1 + round), startTime, endTime, status: 'CONFIRMED', mechanicId },
    contactName: shop.owner.fullName,
  });
  for (let round = 0; round < ROUNDS; round++) {
    // Each second time the two only overlap.
    const other: [string, string] = round % 2 === 0 ? ['10:00', '11:00'] : ['10:30', '11:30'];
    const answers = await Promise.all([
      records.ask('POST', '/appointments', visit(round, '10:00', '11:00')),
      colleague.ask('POST', '/appointments', visit(round, ...other)),
    ]);
    const statuses = answers.map((answer) => answer.status());
    expect(statuses.toSorted(), `Round ${round}`).toEqual([201, 409]);
    const refused = answers.find((answer) => answer.status() === 409);
    expect(await refused?.json()).toMatchObject({ code: 'MECHANIC_BUSY' });
  }
  const found = await records.send('GET', `/appointments?from=${dayIn(1)}&to=${dayIn(ROUNDS)}`);
  expect(((await found.json()) as { appointments: object[] }).appointments).toHaveLength(ROUNDS);
});

test('closes the shop on a day and takes that back', async ({ page, shop }) => {
  await signIn(page, shop.owner);
  await open(page, `/calendar?day=${dayIn(3)}`);
  await page.getByRole('link', { name: 'Zile libere' }).click();
  await page.getByLabel('Cine').selectOption({ label: 'Tot service-ul' });
  await expect(page.getByLabel('Prima zi')).toHaveValue(dayIn(3));
  await page.getByRole('textbox', { name: /^Motiv/ }).fill('Inventar');
  await page.getByRole('button', { name: 'Salvează zilele libere' }).click();

  await expect(page).toHaveURL(`/calendar?day=${dayIn(3)}`);
  await expect(page.getByRole('main')).toContainText('Inventar');
  await page.getByRole('button', { name: 'Șterge zilele libere' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Șterge zilele libere' }).click();
  await expect(page.getByRole('main')).not.toContainText('Inventar');
});

test('opens on Saturdays once the owner says so', async ({ page, shop }) => {
  await signIn(page, shop.owner);
  await open(page, '/shop/settings');
  await page.getByRole('checkbox', { name: 'sâmbătă' }).check();
  await page.getByLabel('sâmbătă, până la').fill('13:00');
  await page.getByRole('button', { name: 'Salvează setările' }).click();
  await expect(page.getByRole('heading', { name: 'Date service' })).toBeVisible();

  await open(page, '/shop/settings');
  await expect(page.getByLabel('sâmbătă, până la')).toHaveValue('13:00');
  await expect(page.getByRole('checkbox', { name: 'duminică' })).not.toBeChecked();
});

test('shows whole opening hours with enlarged text, whatever the clock of the phone', async ({
  page,
  shop,
}) => {
  await signIn(page, shop.owner);
  await open(page, '/shop/settings');
  await expect(page.getByLabel('luni, de la')).toBeVisible();
  // Android enlarges the text and nothing else. Every size of a text is one of these.
  await page.evaluate(() => {
    const { style } = document.documentElement;
    const sizes = getComputedStyle(document.documentElement);
    for (const name of [...sizes].filter((property) => property.startsWith('--font-size'))) {
      style.setProperty(name, `calc(${sizes.getPropertyValue(name)} * 1.8)`);
    }
  });

  const cutOff = await page.locator('input[type=time]').evaluateAll((fields: HTMLInputElement[]) =>
    fields
      .map((field) => {
        const given = field.offsetWidth;
        // The browser knows how long a time is, with AM and PM if the phone has them.
        field.style.width = 'max-content';
        field.style.minWidth = '0';
        return { given, needed: field.offsetWidth };
      })
      .filter(({ given, needed }) => given < needed),
  );
  expect(cutOff).toEqual([]);
});

for (const timezoneId of ['Europe/Lisbon', 'Asia/Tokyo']) {
  test.describe(`in a browser in ${timezoneId}`, () => {
    test.use({ timezoneId });

    test('ten o’clock is ten o’clock on both sides of the nights when the clocks change', async ({
      page,
      shop,
      records,
    }) => {
      const mechanicId = await records.ownId();
      await signIn(page, shop.owner);
      for (const sunday of [nextChange('march'), nextChange('october')]) {
        for (const day of [plus(sunday, -1), sunday]) {
          await open(page, `/appointments/new?mechanicId=${mechanicId}`);
          await bookStranger(page, `Client ${day}`, day, '10:00');
          await save(page);
          await expect(page.getByRole('heading', { name: '10:00–11:00' })).toBeVisible();
          await open(page, `/calendar?day=${day}`);
          await expect(
            page
              .getByRole('main')
              .getByRole('listitem')
              .filter({ hasText: `Client ${day}` }),
          ).toContainText('10:00–11:00');
        }
      }

      await open(page, `/appointments/new?mechanicId=${mechanicId}`);
      await bookStranger(page, 'Noaptea', nextChange('march'), '03:30');
      await save(page);
      await expect(page.getByText(/^Ora aceasta nu există/)).toBeVisible();
    });
  });
}
