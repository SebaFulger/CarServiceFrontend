import { fillSignIn, signIn } from './support/steps';
import { expect, test } from './support/test';

test('signs in from the front page and works in the own shop', async ({ page, shop }) => {
  await page.goto('/');
  await page.getByRole('banner').getByRole('link', { name: 'Intră în cont' }).click();
  await fillSignIn(page, shop.owner.email, shop.owner.password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('heading', { name: 'Nicio mașină încă' })).toBeVisible();

  await page.goto('/shop');
  await expect(page.getByRole('definition').filter({ hasText: shop.name })).toBeVisible();
});

test('lets nobody in with a wrong password, and lets them try again', async ({ page, shop }) => {
  await page.goto('/sign-in');
  await fillSignIn(page, shop.owner.email, 'nu este parola mea');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Emailul sau parola nu sunt corecte.');

  await page.goto('/vehicles');
  await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();

  await fillSignIn(page, shop.owner.email, shop.owner.password);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Mașini' })).toBeVisible();
});

test('stays on the page and signed in after a reload', async ({ page, shop }) => {
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Cont' }).click();
  await expect(page.getByRole('definition').filter({ hasText: shop.owner.email })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Cont', exact: true })).toBeVisible();
  await expect(page.getByRole('definition').filter({ hasText: shop.owner.email })).toBeVisible();
});

test('asks for the password again after signing out', async ({ context, page, shop }) => {
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Cont' }).click();
  await page.getByRole('button', { name: 'Ieși din cont' }).click();
  await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
  // The page forgets the session by itself. The cookie that could renew it has to go as well.
  const secret = (await context.cookies()).filter(({ httpOnly }) => httpOnly);
  expect(secret.map(({ name }) => name)).toEqual([]);

  await page.goto('/vehicles');
  await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
});
