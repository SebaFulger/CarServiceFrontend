import { Page } from '@playwright/test';
import { expectAccessible } from './support/accessibility';
import { takePhoto } from './support/photos';
import { chooseLogo } from './support/steps';
import { expect, Person, test } from './support/test';

// Each test looks at several pages, twice. In WebKit that takes most of the usual 30 seconds.
test.describe.configure({ timeout: 90_000 });

const LANGUAGES = [
  {
    locale: 'ro-RO',
    password: 'Parolă',
    signIn: 'Intră în cont',
    choosePhotos: 'Alege fișiere',
    notSaved: 'Fișiere nesalvate încă',
    photo: /^Poza 1/,
    addLogo: 'Adaugă sigla',
    makeLink: 'Fă un link',
    linkAddress: 'Linkul pentru client',
    deadLink: 'Linkul nu mai este bun',
    noLink: 'Deschide din nou linkul',
    exportCustomers: 'Descarcă clienții',
    usualJobs: 'Adaugă o lucrare obișnuită',
    mileage: 'Kilometraj',
    reason: 'De ce este corect așa',
    save: 'Salvează lucrarea',
    search: 'Caută orice',
    accountPassword: 'Parola contului tău din acest service',
  },
  {
    locale: 'en-GB',
    password: 'Password',
    signIn: 'Sign in',
    choosePhotos: 'Choose files',
    notSaved: 'Files not saved yet',
    photo: /^Photo 1/,
    addLogo: 'Add a logo',
    makeLink: 'Make a link',
    linkAddress: 'Link for the customer',
    deadLink: 'This link no longer works',
    noLink: 'Open the link again',
    exportCustomers: 'Download customers',
    usualJobs: 'Add a usual job',
    mileage: 'Mileage',
    reason: 'Why this is right',
    save: 'Save work order',
    search: 'Search everything',
    accountPassword: 'Password of your account at this shop',
  },
];

for (const { locale, ...words } of LANGUAGES) {
  test.describe(locale, () => {
    test.use({ locale });

    async function enter(page: Page, { email, password }: Person): Promise<void> {
      await page.goto('/sign-in');
      await page.getByRole('textbox', { name: 'Email' }).fill(email);
      await page.getByLabel(words.password, { exact: true }).fill(password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page).toHaveURL('/today');
    }

    test('photos, a link for the customer and the page behind it have no barriers', async ({
      page,
      otherDevice,
      shop,
      records,
    }) => {
      const car = await records.add('vehicles', {
        licensePlate: 'CJ 01 LUA',
        brand: 'Dacia',
        model: 'Logan',
        vin: 'UU1KSD0A658123456',
        fuel: 'DIESEL',
      });
      await records.addWork(car, { warrantyNote: '12 luni' });
      await enter(page, shop.owner);
      await page.goto(`/vehicles/${car}`);
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: words.choosePhotos }).click(),
      ]);
      await chooser.setFiles([
        await takePhoto(page, 1),
        { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('text') },
      ]);
      await expect(page.getByRole('img', { name: words.photo })).toBeVisible();
      await expect(page.getByRole('list', { name: words.notSaved })).toBeVisible();
      await page.getByRole('button', { name: words.makeLink }).click();
      const address = page.getByRole('textbox', { name: words.linkAddress });
      await expect(address).toBeVisible();
      await expectAccessible(page);

      await otherDevice.goto(await address.inputValue());
      await expect(otherDevice.getByText('Dacia Logan')).toBeVisible();
      await expectAccessible(otherDevice);
      await otherDevice.reload();
      await expect(otherDevice.getByRole('heading', { name: words.noLink })).toBeVisible();
      await expectAccessible(otherDevice);
      await otherDevice.goto('/s#made-up');
      await expect(otherDevice.getByRole('heading', { name: words.deadLink })).toBeVisible();
      await expectAccessible(otherDevice);
    });

    test('the form of a job, templates, search, exports and logo have no barriers', async ({
      page,
      shop,
      records,
    }) => {
      const customerId = await records.add('customers', { name: 'Ana Pop', phone: '0744123456' });
      const car = await records.add('vehicles', {
        licensePlate: 'CJ 01 LUA',
        brand: 'Dacia',
        model: 'Logan',
        customerId,
      });
      const job = await records.addWork(car);
      const template = await records.add('job-templates', {
        name: 'Revizie',
        lines: [{ kind: 'PART', description: 'Filtru', quantity: 1 }],
      });
      await enter(page, shop.owner);
      const main = page.getByRole('main');
      for (const [address, content] of [
        ['/job-templates', main.getByText('Revizie')],
        [`/job-templates/${template}`, main.getByRole('textbox').first()],
        [`/service-records/${job}`, main.getByText('Schimb ulei')],
        ['/service-records', main.getByText('Schimb ulei')],
        ['/exports', main.getByRole('button', { name: words.exportCustomers })],
      ] as const) {
        await page.goto(address);
        await expect(content.first()).toBeVisible();
        await expectAccessible(page);
      }

      await page.goto(`/vehicles/${car}/service-records/new`);
      await page.getByRole('button', { name: words.usualJobs }).click();
      await expectAccessible(page);
      await page.getByRole('button', { name: 'Revizie' }).click();
      await page.getByRole('textbox', { name: words.mileage }).fill('7');
      await page.getByRole('button', { name: words.save }).click();
      await expect(page.getByRole('textbox', { name: words.reason })).toBeVisible();
      await expectAccessible(page);

      await page.goto('/shop');
      await chooseLogo(page, words.addLogo, await takePhoto(page, 2));
      await expect(main.getByRole('img')).toBeVisible();
      await expectAccessible(page);

      await page.goto('/vehicles');
      const searchPage = page.getByRole('link', { name: words.search });
      const box = page.getByRole('combobox', { name: words.search });
      await expect(searchPage.or(box)).toBeVisible();
      if (await searchPage.isVisible()) {
        await searchPage.click();
      }
      await box.fill('ulei');
      await expect(page.getByRole('option').first()).toBeVisible();
      await expectAccessible(page);

      // With a weak signal people read the last results for seconds, until the next ones are here.
      const answers: (() => void)[] = [];
      await page.route('**/api/v1/search?*', async (route) => {
        await new Promise<void>((answer) => answers.push(answer));
        await route.continue();
      });
      await box.fill('schimb');
      await expect(page.getByRole('listbox')).toHaveAttribute('aria-busy', 'true');
      await expectAccessible(page);
      expect(answers).toHaveLength(1);
      answers[0]();
      await expect(page.getByRole('listbox')).not.toHaveAttribute('aria-busy');
    });

    test('confirming a new email has no barriers', async ({ page, shop, records, mailbox }) => {
      const newEmail = `nou-${shop.owner.email}`;
      await records.send('POST', '/users/me/email-change', {
        newEmail,
        currentPassword: shop.owner.password,
      });
      await page.goto(await mailbox.nextLinkTo(newEmail));
      await page.getByRole('main').getByRole('button').first().click();
      const password = page.getByLabel(words.accountPassword);
      await expect(password).toBeVisible();
      await expectAccessible(page);
      await password.fill('gresit');
      await password.press('Enter');
      await expect(page.getByRole('main')).toContainText(shop.name);
      await expect(password).toHaveAttribute('aria-invalid', 'true');
      await expectAccessible(page);
    });
  });
}
