import { Page } from '@playwright/test';
import { expect, Person } from './test';

export async function fillSignIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Parolă', { exact: true }).fill(password);
}

export async function signIn(page: Page, { email, password }: Person): Promise<void> {
  await page.goto('/sign-in');
  await fillSignIn(page, email, password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('heading', { name: 'Mașini' })).toBeVisible();
}

/** What can be done with a record stands next to its heading on a desktop, and in a menu on a phone. */
export async function choose(page: Page, action: string): Promise<void> {
  const button = page.getByRole('button', { name: action });
  const menu = page.getByRole('button', { name: 'Mai multe acțiuni' });
  await expect(button.or(menu)).toBeVisible();
  if (await menu.isVisible()) {
    await menu.click();
  }
  await button.click();
}
