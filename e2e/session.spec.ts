import { Route } from '@playwright/test';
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
  await expect(page.getByRole('alert')).toContainText('Emailul sau parola nu sunt corecte.');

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

for (const tab of ['open', 'closed']) {
  test(`leaves the next person signed in when a sign-out comes late, their tab ${tab}`, async ({
    context,
    page: vlad,
    shop,
    otherShop,
  }) => {
    await vlad.goto('/sign-in');
    await fillSignIn(vlad, otherShop.owner.email, otherShop.owner.password);
    const ana = await context.newPage();
    // Her tab does not hear in time that he has signed in. Left to chance, this race seldom shows a mistake.
    await ana.addInitScript(() => {
      BroadcastChannel.prototype.addEventListener = () => undefined;
    });
    await signIn(ana, shop.owner);
    await ana.getByRole('link', { name: 'Cont' }).click();

    // While Vlad's sign-in is on its way, Ana's sign-out has to wait. By the time it goes, the cookie is his.
    const signingIn = Promise.withResolvers<Route>();
    const signingOut = Promise.withResolvers<Route>();
    await vlad.route('/api/v1/auth/login', signingIn.resolve, { times: 1 });
    await ana.route('/api/v1/auth/logout*', signingOut.resolve, { times: 1 });
    await vlad.keyboard.press('Enter');
    const login = await signingIn.promise;
    await ana.getByRole('button', { name: 'Ieși din cont' }).click();
    await login.continue();
    await expect(vlad.getByRole('heading', { name: 'Mașini' })).toBeVisible();
    if (tab === 'closed') {
      await vlad.close();
    }
    await (await signingOut.promise).continue();
    await expect(ana.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();

    const next = tab === 'closed' ? await context.newPage() : vlad;
    await next.goto('/account');
    await expect(
      next.getByRole('definition').filter({ hasText: otherShop.owner.email }),
    ).toBeVisible();
  });
}
