import { choose, fillSignIn, signIn } from './support/steps';
import { expect, test } from './support/test';

test('adds a car together with its new customer, also after a mistake', async ({
  page,
  shop,
  records,
}) => {
  await records.add('vehicles', { licensePlate: 'CJ 01 LUA', brand: 'Skoda', model: 'Fabia' });
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Mașină nouă' }).click();
  const plate = page.getByRole('textbox', { name: 'Număr de înmatriculare' });
  await plate.fill('CJ 01 LUA');
  await page.getByRole('textbox', { name: 'Marcă' }).fill('Dacia');
  await page.getByRole('textbox', { name: 'Model' }).fill('Logan');
  await page.getByRole('combobox', { name: 'Client' }).fill('Zefira Țurcanu');
  await page.getByRole('option', { name: 'Adaugă „Zefira Țurcanu”' }).click();
  await expect(page.getByRole('textbox', { name: 'Telefon' })).toBeFocused();
  await page.keyboard.type('0744 123 456');
  await page.getByRole('button', { name: 'Salvează mașina' }).click();
  await expect(page.getByText('Ai deja o mașină cu acest număr.')).toBeVisible();

  await plate.fill('CJ 02 LUA');
  await page.getByRole('button', { name: 'Salvează mașina' }).click();
  await expect(page.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();
  await page.getByRole('link', { name: 'Zefira Țurcanu' }).click();
  await expect(page.getByRole('link', { name: '0744 123 456' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('CJ 02 LUA');

  await page.getByRole('link', { name: 'Clienți', exact: true }).click();
  await expect(page.getByRole('status').getByText('1 client')).toBeAttached();
});

for (const { what, option, named } of [
  { what: 'a sale leaves', option: /^Mașina a fost vândută/, named: 'Ana Pop' },
  { what: 'a correction moves', option: /^Clientul a fost trecut greșit/, named: 'Vlad Câmpean' },
]) {
  test(`${what} past work with the right customer`, async ({ page, shop, records }) => {
    const ana = await records.add('customers', { name: 'Ana Pop' });
    await records.add('customers', { name: 'Vlad Câmpean', phone: '0755 000 111' });
    const car = await records.add('vehicles', {
      licensePlate: 'CJ 01 LUA',
      brand: 'Dacia',
      model: 'Logan',
      customerId: ana,
    });
    await signIn(page, shop.owner);
    await page.goto(`/vehicles/${car}`);
    await page.getByRole('link', { name: 'Lucrare nouă' }).click();
    await page.getByRole('textbox', { name: 'Kilometraj' }).fill('125000');
    await page.getByRole('textbox', { name: 'Ce s-a lucrat' }).fill('Schimb ulei');
    await page.getByRole('button', { name: 'Adaugă manoperă' }).click();
    await page.getByRole('textbox', { name: 'Descriere' }).fill('Schimb ulei și filtru');
    await page.getByRole('textbox', { name: 'Preț unitar (lei)' }).fill('390,50');
    await page.getByRole('button', { name: 'Salvează lucrarea' }).click();
    await expect(page.getByRole('heading', { name: 'Lucrare', exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Dacia Logan' }).click();
    await expect(page.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();

    await page.getByRole('link', { name: 'Mașina are alt proprietar' }).click();
    await page.getByRole('radio', { name: option }).check();
    await page.getByRole('main').getByRole('combobox').fill('0755');
    await page.getByRole('option', { name: 'Vlad Câmpean' }).click();
    await page.getByRole('button', { name: 'Schimbă proprietarul' }).click();
    await expect(page.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Vlad Câmpean' })).toBeVisible();

    await page.getByRole('link', { name: 'Schimb ulei' }).click();
    await expect(page.getByRole('heading', { name: 'Lucrare', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: named })).toBeVisible();
  });
}

test('archives a customer and brings them back', async ({ page, shop, records }) => {
  await records.add('customers', { name: 'Ana Pop' });
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Clienți' }).click();
  await page.getByRole('link', { name: 'Ana Pop' }).click();
  await choose(page, 'Arhivează clientul');
  await expect(page.getByText('În arhivă din')).toBeVisible();

  await page.getByRole('link', { name: 'Clienți', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Niciun client încă' })).toBeVisible();
  await page.getByRole('radio', { name: 'Arhivați' }).check();
  await page.getByRole('link', { name: 'Ana Pop' }).click();
  await page.getByRole('button', { name: 'Readu din arhivă' }).click();
  await expect(page.getByText('În arhivă din')).toBeHidden();

  await page.getByRole('link', { name: 'Clienți', exact: true }).click();
  await page.getByRole('radio', { name: 'Activi' }).check();
  await expect(page.getByRole('link', { name: 'Ana Pop' })).toBeVisible();
});

test('papers are valid through their last day in the shop', async ({ page, shop, records }) => {
  const car = await records.add('vehicles', {
    licensePlate: 'CJ 01 LUA',
    brand: 'Dacia',
    model: 'Logan',
    inspectionExpiresOn: '2027-05-13',
    insuranceExpiresOn: '2027-05-14',
    roadTaxExpiresOn: '2027-05-15',
  });
  await signIn(page, shop.owner);
  // A quarter to midnight in Cluj. In UTC it is still the evening, and in Asia the next day.
  await page.clock.setFixedTime('2027-05-14T20:45:00Z');
  await page.goto(`/vehicles/${car}`);
  const papers = page.getByRole('definition').filter({ hasText: '2027' });
  await expect(papers).toHaveText([/a expirat pe 13/, /până pe 14/, /până pe 15/]);
  await page.clock.setFixedTime('2027-05-14T21:15:00Z');
  await page.reload();
  await expect(papers).toHaveText([/a expirat pe 13/, /a expirat pe 14/, /până pe 15/]);
});

test('tells the second of two people that the customer has changed', async ({
  page,
  otherDevice,
  shop,
  records,
}) => {
  const ana = await records.add('customers', { name: 'Ana Pop', phone: '0744 000 001' });
  for (const device of [page, otherDevice]) {
    await signIn(device, shop.owner);
    await device.goto(`/customers/${ana}/edit`);
    await expect(device.getByRole('textbox', { name: 'Telefon' })).toHaveValue('0744 000 001');
  }
  await otherDevice.getByRole('textbox', { name: 'Telefon' }).fill('0744 000 002');
  await otherDevice.getByRole('button', { name: 'Salvează clientul' }).click();
  await expect(otherDevice.getByRole('link', { name: '0744 000 002' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Adresă' }).fill('Strada Horea 5');
  await page.getByRole('button', { name: 'Salvează clientul' }).click();
  await expect(page.getByRole('alert')).toContainText('Altcineva a salvat modificări între timp.');
  await expect(page.getByRole('textbox', { name: 'Adresă' })).toHaveValue('Strada Horea 5');
  await page.getByRole('button', { name: 'Încarcă varianta salvată' }).click();
  await expect(page.getByRole('textbox', { name: 'Telefon' })).toHaveValue('0744 000 002');
  await page.getByRole('textbox', { name: 'Adresă' }).fill('Strada Horea 5');
  await page.getByRole('button', { name: 'Salvează clientul' }).click();
  await expect(page.getByRole('link', { name: '0744 000 002' })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Strada Horea 5');
});

test('leaves no customer behind in the browser', async ({
  context,
  page,
  shop,
  otherShop,
  records,
}) => {
  const written: string[] = [];
  context.on('console', (message) => written.push(message.text()));
  const expectNoTrace = async () => {
    const kept = await page.evaluate(() =>
      JSON.stringify([
        document.title,
        history.state,
        Object.entries(localStorage),
        Object.entries(sessionStorage),
      ]),
    );
    const cookies = (await context.cookies()).map(({ value }) => value);
    const traces = [page.url(), kept, ...cookies, ...written].map(decodeURIComponent).join('\n');
    expect(traces).not.toMatch(/zefir|țurcanu|0744|123.?456/i);
  };

  for (const [licensePlate, customer] of [
    ['CJ 01 LUA', { name: 'Zefira Țurcanu', phone: '0744 123 456' }],
    ['CJ 02 LUA', { name: 'Dan Rus' }],
  ] as const) {
    const customerId = await records.add('customers', customer);
    const car = { licensePlate, brand: 'Dacia', model: 'Logan', customerId };
    await records.addWork(await records.add('vehicles', car));
  }
  const lists = [
    { list: 'Mașini', one: '1 mașină', all: '2 mașini' },
    { list: 'Lucrări', one: '1 lucrare', all: '2 lucrări' },
    { list: 'Clienți', one: '1 client', all: '2 clienți' },
  ];
  const search = page.getByRole('searchbox');
  const status = page.getByRole('status');

  await signIn(page, shop.owner);
  for (const { list, one, all } of lists) {
    await page.getByRole('link', { name: list, exact: true }).click();
    await expect(page.getByRole('heading', { name: list, exact: true })).toBeVisible();
    for (const typed of ['zefira', '0744 123 456']) {
      await search.fill('');
      await expect(status.getByText(all)).toBeAttached();
      await search.fill(typed);
      await expect(status.getByText(one, { exact: true })).toBeAttached();
      await expectNoTrace();
    }
  }
  await page.getByRole('link', { name: 'Zefira Țurcanu' }).click();
  await expect(page.getByRole('heading', { name: 'Zefira Țurcanu' })).toBeVisible();
  await expectNoTrace();
  await page.goBack();
  await expect(search).toHaveValue('0744 123 456');

  await page.getByRole('link', { name: 'Cont' }).click();
  await page.getByRole('button', { name: 'Ieși din cont' }).click();
  await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
  await fillSignIn(page, otherShop.owner.email, otherShop.owner.password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  for (const { list } of lists) {
    await page.getByRole('link', { name: list, exact: true }).click();
    await expect(page.getByRole('heading', { name: list, exact: true })).toBeVisible();
    await expect(search).toHaveValue('');
  }
  await expectNoTrace();
});

test('opens a row that is tapped right after typing, on a slow connection too', async ({
  page,
  shop,
  records,
}) => {
  await records.add('customers', { name: 'Zefira Țurcanu' });
  await signIn(page, shop.owner);
  await page.route('**/chunk-*.js', async (route) => {
    await new Promise((arrived) => setTimeout(arrived, 500));
    await route.continue();
  });
  await page.goto('/customers');
  const row = page.getByRole('main').getByRole('link', { name: 'Zefira Țurcanu' });
  await expect(row).toBeVisible({ timeout: 15_000 });
  await page.getByRole('searchbox').fill('zefira');
  // The search starts a quarter of a second after the last letter, and the page of the customer is still on its way then.
  await row.click();
  await expect(page.getByRole('heading', { name: 'Zefira Țurcanu' })).toBeVisible({
    timeout: 15_000,
  });
});
