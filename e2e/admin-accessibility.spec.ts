import { expectAccessible } from './support/accessibility';
import { expect, test } from './support/test';

for (const { locale, ...words } of [
  { locale: 'ro-RO', password: 'Parolă', signIn: 'Intră în cont', reason: 'Motivul' },
  { locale: 'en-GB', password: 'Password', signIn: 'Sign in', reason: 'Reason' },
]) {
  test.describe(locale, () => {
    test.use({ locale });

    test('the admin area has no barriers', async ({ page, shop, admin }) => {
      await page.goto('/admin');
      const email = page.getByRole('textbox', { name: 'Email' });
      await expect(email).toBeVisible();
      await expectAccessible(page);
      await email.fill(admin.email);
      await page.getByLabel(words.password, { exact: true }).fill(admin.password);
      await page.getByRole('button', { name: words.signIn }).click();
      await page.getByRole('searchbox').fill(shop.name);
      await page.getByRole('searchbox').press('Enter');
      await expect(page.getByRole('link', { name: shop.name })).toBeVisible();
      await expect(page.getByRole('link', { name: 'SMS' })).toBeVisible();
      await expectAccessible(page);
      await page.getByRole('link', { name: shop.name }).click();
      // Of the two forms, each with a reason of its own.
      const reason = page.getByRole('textbox', { name: words.reason }).first();
      await expect(reason).toBeVisible();
      await expectAccessible(page);
      await reason.fill('ab');
      await reason.press('Tab');
      await page.getByRole('main').getByRole('button').first().click();
      await expect(reason).toHaveAttribute('aria-invalid', 'true');
      await expectAccessible(page);
      await page.goBack();
      await page.getByRole('link', { name: 'SMS' }).click();
      await expect(reason).toBeVisible();
      await expectAccessible(page);
    });
  });
}
