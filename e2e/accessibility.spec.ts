import { randomUUID } from 'node:crypto';
import { expectAccessible } from './support/accessibility';
import { expect, test } from './support/test';

// Each test looks at up to a dozen pages, twice. In WebKit that takes most of the usual 30 seconds.
test.describe.configure({ timeout: 90_000 });

const LANGUAGES = [
  {
    locale: 'ro-RO',
    email: 'Email',
    password: 'Parolă',
    signIn: 'Intră în cont',
    signedIn: 'a intrat în cont',
    emailSent: 'Uită-te în email',
    sendLink: 'Trimite linkul',
    deadLink: 'Linkul nu mai este bun',
    noLink: 'Deschide linkul din email',
    createAccount: 'Creează contul',
    continue: 'Continuă',
    openInvitation: 'Vezi invitația',
    joinTeam: 'Intră în echipa',
    more: 'Mai multe acțiuni',
    deleteCar: 'Șterge mașina',
    noMatch: 'Niciun client nu se potrivește',
  },
  {
    locale: 'en-GB',
    email: 'Email',
    password: 'Password',
    signIn: 'Sign in',
    signedIn: 'signed in',
    emailSent: 'Check your email',
    sendLink: 'Send the link',
    deadLink: 'This link no longer works',
    noLink: 'Open the link in your email',
    createAccount: 'Create account',
    continue: 'Continue',
    openInvitation: 'See the invitation',
    joinTeam: 'Join the team of',
    more: 'More actions',
    deleteCar: 'Delete vehicle',
    noMatch: 'No customer matches',
  },
];

for (const { locale, ...words } of LANGUAGES) {
  test.describe(locale, () => {
    test.use({ locale });

    test('the pages of links and accounts have no barriers', async ({ page, request, mailbox }) => {
      const heading = page.getByRole('heading', { level: 1 });
      for (const address of [
        '/',
        '/terms',
        '/privacy',
        '/data-processing',
        '/cookies',
        '/sign-in',
        '/register',
        '/forgot-password',
      ]) {
        await page.goto(address);
        await expect(heading).toBeVisible();
        await expectAccessible(page);
      }
      await page.getByRole('button', { name: words.sendLink }).click();
      await expect(page.getByRole('textbox', { name: words.email })).toBeFocused();
      await expectAccessible(page);
      await page.getByRole('textbox', { name: words.email }).fill(`${randomUUID()}@example.test`);
      await page.getByRole('button', { name: words.sendLink }).click();
      await expect(heading).toHaveText(words.emailSent);
      await expectAccessible(page);

      for (const address of [
        '/confirm-registration',
        '/confirm-email',
        '/reset-password',
        '/accept-invitation',
      ]) {
        await page.goto(address);
        await expect(heading).toHaveText(words.noLink);
        await expectAccessible(page);
        await page.goto(`${address}#made-up`);
        await expect(heading).not.toHaveText(words.noLink);
        await expectAccessible(page);
      }
      await page.getByRole('button', { name: words.openInvitation }).click();
      await expect(heading).toHaveText(words.deadLink);
      await expectAccessible(page);

      const email = `${randomUUID()}@example.test`;
      await request.post('/api/v1/auth/register', { data: { email, language: 'RO' } });
      await page.goto(await mailbox.nextLinkTo(email));
      await page.getByRole('button', { name: words.continue }).click();
      await expect(page.getByRole('textbox').first()).toBeVisible();
      await expectAccessible(page);
      await page.getByRole('button', { name: words.createAccount }).click();
      await expect(page.getByRole('textbox').first()).toBeFocused();
      await expectAccessible(page);
    });

    test('the pages of an owner have no barriers', async ({
      page,
      otherDevice,
      shop,
      request,
      mailbox,
    }) => {
      const { email, password } = shop.owner;
      const session = await request.post('/api/v1/auth/mobile/login', {
        data: { email, password },
      });
      const { accessToken } = (await session.json()) as { accessToken: string };
      const colleague = `${randomUUID()}@example.test`;
      await request.post('/api/v1/invitations', {
        headers: { Authorization: `Bearer ${accessToken}` },
        data: { email: colleague, role: 'MECHANIC' },
      });
      await otherDevice.goto(await mailbox.nextLinkTo(colleague));
      await otherDevice.getByRole('button', { name: words.openInvitation }).click();
      await expect(otherDevice.getByRole('heading', { level: 1 })).toContainText(words.joinTeam);
      await expectAccessible(otherDevice);

      await page.goto('/sign-in');
      await page.getByRole('textbox', { name: words.email }).fill(email);
      await page.getByLabel(words.password, { exact: true }).fill(password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page).toHaveURL('/today');
      const main = page.getByRole('main');
      const field = main.getByRole('textbox').first();
      for (const [address, content] of [
        ['/account', main.getByText(email)],
        ['/account/name', field],
        ['/account/email', field],
        ['/team', main.getByText(colleague)],
        ['/team/new', field],
        ['/audit-log', main.getByText(words.signedIn).first()],
        ['/shop', main.getByText(shop.name)],
        ['/shop/edit', field],
      ] as const) {
        await page.goto(address);
        await expect(content).toBeVisible();
        await expectAccessible(page);
      }
    });

    test('the pages of customers and cars have no barriers', async ({ page, shop, records }) => {
      const customer = {
        name: 'Ana Pop',
        phone: '0744 123 456',
        email: 'ana@example.test',
        address: 'Strada Horea 5',
        notes: 'Sună după ora 16',
        preferredChannel: 'SMS',
        smsConsent: true,
      };
      const ana = await records.add('customers', customer);
      const car = await records.add('vehicles', {
        licensePlate: 'CJ 01 LUA',
        vin: 'UU1KSD0A658123456',
        brand: 'Dacia',
        model: 'Logan',
        fuel: 'DIESEL',
        mileageKm: 125_000,
        notes: 'Cheia de rezervă e la noi',
        inspectionExpiresOn: '2020-01-31',
        insuranceExpiresOn: '2099-01-31',
        customerId: ana,
      });

      await page.goto('/sign-in');
      await page.getByRole('textbox', { name: words.email }).fill(shop.owner.email);
      await page.getByLabel(words.password, { exact: true }).fill(shop.owner.password);
      await page.getByRole('button', { name: words.signIn }).click();
      await expect(page).toHaveURL('/today');
      const main = page.getByRole('main');
      const field = main.getByRole('textbox').first();
      for (const [address, content] of [
        ['/customers', main.getByText(customer.name)],
        [`/customers/${ana}`, main.getByText('CJ 01 LUA')],
        [`/customers/${ana}/edit`, field],
        ['/customers/new', field],
        ['/vehicles', main.getByText('CJ 01 LUA')],
        ['/vehicles/new', field],
        [`/vehicles/${car}/edit`, field],
      ] as const) {
        await page.goto(address);
        await expect(content).toBeVisible();
        await expectAccessible(page);
      }

      await page.goto('/customers');
      await page.getByRole('searchbox').fill('nimeni');
      await expect(page.getByRole('heading', { name: words.noMatch })).toBeVisible();
      await expectAccessible(page);

      await page.goto(`/vehicles/${car}/owner`);
      await page.getByRole('main').getByRole('combobox').fill('ana');
      await expect(page.getByRole('option', { name: customer.name })).toBeVisible();
      await expectAccessible(page);

      await page.goto(`/vehicles/${car}`);
      const remove = page.getByRole('button', { name: words.deleteCar });
      const more = page.getByRole('button', { name: words.more });
      await expect(remove.or(more)).toBeVisible();
      if (await more.isVisible()) {
        await more.click();
        await expect(remove).toBeVisible();
        await expectAccessible(page);
      }
      await remove.click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await expectAccessible(page);
    });
  });
}
