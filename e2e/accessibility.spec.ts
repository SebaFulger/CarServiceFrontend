import { randomUUID } from 'node:crypto';
import { expectAccessible } from './support/accessibility';
import { expect, test } from './support/test';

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
    openInvitation: 'Vezi invitația',
    joinTeam: 'Intră în echipa',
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
    openInvitation: 'See the invitation',
    joinTeam: 'Join the team of',
  },
];

for (const { locale, ...words } of LANGUAGES) {
  test.describe(locale, () => {
    test.use({ locale });

    test('the pages of links and accounts have no barriers', async ({ page }) => {
      const heading = page.getByRole('heading', { level: 1 });
      for (const address of ['/', '/sign-in', '/register', '/forgot-password']) {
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
      await expect(page).toHaveURL('/vehicles');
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
  });
}
