import { expectAccessible } from './support/accessibility';
import { fillSignIn, signIn } from './support/steps';
import { expect, test } from './support/test';

const CAR = { licensePlate: 'CJ 01 LUA', brand: 'Dacia', model: 'Logan' };

test('erases only whom the owner names, also while a colleague is writing', async ({
  page,
  otherDevice,
  shop,
  mechanic,
  records,
}) => {
  const zefira = await records.add('customers', { name: 'Zefira Țurcanu', phone: '0744123456' });
  const dan = await records.add('customers', { name: 'Dan Rus' });
  const car = await records.add('vehicles', { ...CAR, customerId: zefira });
  await records.add('vehicles', { ...CAR, licensePlate: 'CJ 02 LUA', customerId: dan });
  const job = await records.addWork(car);
  await signIn(otherDevice, mechanic);
  await otherDevice.goto(`/service-records/${job}/edit`);
  await otherDevice.getByRole('textbox', { name: 'Ce s-a lucrat' }).fill('Zefira a sunat');

  await signIn(page, shop.owner);
  await page.goto(`/customers/${zefira}`);
  await page.getByRole('link', { name: 'Șterge definitiv clientul' }).click();
  await expect(page.getByRole('main')).toContainText('CJ 01 LUA');
  await expect(page.getByRole('main')).toContainText('1 lucrare');
  await expect(page.getByRole('main')).not.toContainText('CJ 02 LUA');
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'DELETE') {
      sent.push(new URL(request.url()).pathname);
    }
  });
  const name = page.getByRole('textbox', { name: 'Scrie numele clientului' });
  const erase = page.getByRole('button', { name: 'Șterge definitiv' });
  await erase.click();
  await expect(name).toBeFocused();
  await name.fill('Dan Rus');
  await erase.click();
  await expect(page.getByText('Nu este numele de pe fișă.')).toBeVisible();
  expect(sent).toEqual([]);
  // Nobody has to find the diacritics on a phone.
  await name.fill('zefira turcanu');
  await erase.click();
  await expect(page.getByRole('heading', { name: 'Clienți', exact: true })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('Dan Rus');
  await expect(page.getByRole('main')).not.toContainText('Zefira');
  expect(sent).toEqual([`/api/v1/customers/${zefira}`]);

  await otherDevice.getByRole('button', { name: 'Salvează lucrarea' }).click();
  await expect(otherDevice.getByRole('alert')).toContainText('Lucrarea nu există');
  const left = await records.send('GET', '/search?q=zefira');
  expect(await left.json()).toEqual({ customers: [], vehicles: [], serviceRecords: [] });
  await page.goBack();
  await expect(page.getByRole('main')).not.toContainText('Zefira');
});

test('shows a mechanic no way to erase or to close', async ({ page, mechanic, records }) => {
  const zefira = await records.add('customers', { name: 'Zefira Țurcanu' });
  await signIn(page, mechanic);
  await page.goto(`/customers/${zefira}`);
  await expect(page.getByRole('heading', { name: 'Zefira Țurcanu' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Șterge definitiv clientul' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Descarcă datele clientului' })).toHaveCount(0);
  await page.goto('/shop');
  await expect(page.getByRole('heading', { name: 'Date service' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Închide contul service-ului' })).toHaveCount(0);
  for (const address of [`/customers/${zefira}/erase`, '/shop/close']) {
    await page.goto(address);
    await expect(page.getByRole('heading', { name: 'Nu ai acces aici' })).toBeVisible();
  }
});

test('closes a shop everywhere at once, and it can come back', async ({
  page,
  context,
  otherDevice,
  browser,
  shop,
  mechanic,
  admin,
  records,
}) => {
  // Five windows of four people. In WebKit that takes half of the usual 30 seconds.
  test.setTimeout(60_000);
  const car = await records.add('vehicles', CAR);
  await records.addWork(car);
  const { url } = await records.share(car);
  await signIn(page, shop.owner);
  await signIn(otherDevice, mechanic);
  const secondTab = await context.newPage();
  await secondTab.goto(`/vehicles/${car}`);
  await expect(secondTab.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();

  await page.goto('/shop');
  await page.getByRole('link', { name: 'Închide contul service-ului' }).click();
  await expect(page.getByRole('main')).toContainText('1 mașină, 1 lucrare');
  const password = page.getByLabel('Parola actuală');
  const close = page.getByRole('main').getByRole('button', { name: 'Închide contul' });
  const question = page.getByRole('alertdialog');
  await password.fill('nu este parola mea');
  await close.click();
  await question.getByRole('button', { name: 'Închide contul' }).click();
  await expect(page.getByText('Parola actuală nu este corectă.')).toBeVisible();
  await password.fill(shop.owner.password);
  await close.click();
  await expect(question).toContainText(shop.name);
  await question.getByRole('button', { name: 'Renunță' }).click();
  await expect(question).toBeHidden();
  expect((await records.send('GET', '/shop')).status(), 'Nothing is closed yet').toBe(200);
  await close.click();
  await question.getByRole('button', { name: 'Închide contul' }).click();

  for (const tab of [page, secondTab]) {
    await expect(tab.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
    await expect(tab.getByRole('main')).toContainText('Contul service-ului este închis.');
    await expect(tab.getByRole('main')).not.toContainText('CJ 01 LUA');
  }
  await otherDevice.getByRole('link', { name: 'Lucrări', exact: true }).click();
  await expect(otherDevice.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
  await fillSignIn(otherDevice, mechanic.email, mechanic.password);
  await otherDevice.keyboard.press('Enter');
  await expect(otherDevice.getByRole('alert')).toContainText('Contul acestui service este închis.');
  await otherDevice.goto(url);
  await expect(otherDevice.getByRole('heading', { name: 'Linkul nu mai este bun' })).toBeVisible();

  const office = await (await browser.newContext()).newPage();
  await office.goto('/admin');
  await fillSignIn(office, admin.email, admin.password);
  await office.keyboard.press('Enter');
  await office.getByRole('searchbox').fill(shop.name);
  await office.getByRole('searchbox').press('Enter');
  await expect(office.getByRole('status').getByText('1 service', { exact: true })).toBeAttached();
  await office.getByRole('link', { name: shop.name }).click();
  await office.getByRole('textbox', { name: 'Motivul' }).fill('A scris proprietarul');
  await office.getByRole('button', { name: 'Redeschide contul închis' }).click();
  await expect(office.getByText(`${shop.name} poate intra din nou.`)).toBeAttached();
  await office.context().close();
  await signIn(page, shop.owner);
  await page.goto(`/vehicles/${car}`);
  await expect(page.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();
});

for (const { locale, ...words } of [
  {
    locale: 'ro-RO',
    password: 'Parolă',
    signIn: 'Intră în cont',
    current: 'Parola actuală',
    close: 'Închide contul',
    closed: 'Contul service-ului este închis.',
    refused: 'Contul acestui service este închis.',
  },
  {
    locale: 'en-GB',
    password: 'Password',
    signIn: 'Sign in',
    current: 'Current password',
    close: 'Close the account',
    closed: 'The shop’s account is closed.',
    refused: 'The account of this shop is closed.',
  },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('closing a shop has no barriers', async ({ page, shop }) => {
      const { email, password } = shop.owner;
      await page.goto('/sign-in');
      await page.getByRole('textbox', { name: 'Email' }).fill(email);
      await page.getByLabel(words.password, { exact: true }).fill(password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page).toHaveURL('/vehicles');
      await page.goto('/shop/close');
      await page.getByLabel(words.current).fill(password);
      await expectAccessible(page);
      await page.getByRole('main').getByRole('button', { name: words.close }).click();
      const question = page.getByRole('alertdialog');
      await expect(question).toBeVisible();
      await expectAccessible(page);
      await question.getByRole('button', { name: words.close }).click();
      await expect(page.getByRole('main')).toContainText(words.closed);
      await expectAccessible(page);
      await page.getByRole('textbox', { name: 'Email' }).fill(email);
      await page.getByLabel(words.password, { exact: true }).fill(password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page.getByRole('alert')).toContainText(words.refused);
      await expectAccessible(page);
    });
  });
}
