import { expectAccessible } from './support/accessibility';
import { expect, test } from './support/test';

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
