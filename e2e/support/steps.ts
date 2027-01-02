import { Download, Locator, Page } from '@playwright/test';
import { Admin } from './admin';
import { Photo } from './photos';
import { expect, Person } from './test';

export async function fillSignIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByLabel('Parolă', { exact: true }).fill(password);
}

export async function signIn(page: Page, { email, password }: Person): Promise<void> {
  await page.goto('/sign-in');
  await fillSignIn(page, email, password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page).toHaveURL('/today');
}

export async function enterAsAdmin(page: Page, { email, password }: Admin): Promise<void> {
  await page.goto('/admin');
  await fillSignIn(page, email, password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('heading', { name: 'Service-uri' })).toBeVisible();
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

/** The menu of a phone has no room for some pages, so there they are on the page of the account. */
export async function openFromMenu(page: Page, name: string, account = 'Cont'): Promise<void> {
  const link = page.getByRole('link', { name, exact: true });
  const more = page.getByRole('link', { name: account, exact: true });
  await expect(link.or(more).first()).toBeVisible();
  if (!(await link.isVisible())) {
    await more.click();
  }
  await link.click();
}

/** Opens a page of the app and waits until it is there. Before that there is one that only says that it is loading. */
export async function open(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

/**
 * Opens a link again, also when only the part after "#" is new. Not by way of a page of the app: WebKit reports an error
 * for each script of it that is still on its way when the page is left.
 */
export async function reopen(page: Page, address: string): Promise<void> {
  await page.goto('about:blank');
  await page.goto(address);
}

/**
 * Chooses a logo on the page of the shop. nginx takes three uploads at once from one address, and here that is the
 * address of all tests. Only its 429 is a reason to try again.
 */
export async function chooseLogo(page: Page, button: string, logo: Photo): Promise<void> {
  let status = 429;
  while (status === 429) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: button }).click(),
    ]);
    const [answer] = await Promise.all([
      page.waitForResponse('**/api/v1/uploads/logo'),
      chooser.setFiles(logo),
    ]);
    status = answer.status();
  }
  expect(status).toBe(200);
}

/** What was downloaded. It has no path here when the browser is in a container. */
export async function contentOf(file: Download): Promise<Buffer> {
  const parts = (await (await file.createReadStream()).toArray()) as Buffer[];
  return Buffer.concat(parts);
}

/** In the admin area. There is one for the access of a shop, and one for its messages. */
export function reasonFor(page: Page, step: string): Locator {
  return page.getByRole('group', { name: step }).getByRole('textbox', { name: 'Motivul' });
}
