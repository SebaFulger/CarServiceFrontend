import { randomUUID } from 'node:crypto';
import { fillSignIn, signIn } from './support/steps';
import { expect, test } from './support/test';

test('registers a shop with any link in the mailbox, also one that a stranger asked for', async ({
  page,
  request,
  mailbox,
}) => {
  const email = `${randomUUID()}@example.test`;
  const password = randomUUID();
  await page.goto('/');
  await page.getByRole('link', { name: 'Creează cont pentru service' }).click();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Trimite linkul' }).click();
  await expect(page.getByRole('heading', { name: 'Uită-te în email' })).toBeVisible();
  const first = await mailbox.nextLinkTo(email);
  await page.getByRole('button', { name: 'Trimite din nou' }).click();
  await expect(page.getByRole('status')).toContainText('Merge linkul din oricare');
  await mailbox.nextLinkTo(email);
  await request.post('/api/v1/auth/register', {
    data: { email, language: 'RO', shopName: 'Service Străin', password: 'parola unui strain' },
  });

  await page.goto(await mailbox.nextLinkTo(email));
  await expect(page, 'The token stays in the address').toHaveURL('/confirm-registration');
  await page.getByRole('button', { name: 'Continuă' }).click();
  await expect(page.getByRole('definition')).toHaveText([email]);
  await expect(page.getByRole('textbox', { name: 'Numele service-ului' })).toHaveValue('');
  await page.getByRole('textbox', { name: 'Numele service-ului' }).fill('Atelier Ștefan & fiii');
  await page.getByRole('textbox', { name: 'Numele tău' }).fill('Ștefan Țurcanu');
  await page.getByLabel('Parolă', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Creează contul' }).click();
  await expect(page.getByRole('status')).toContainText('Contul este creat.');
  await fillSignIn(page, email, password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('heading', { name: 'Nicio mașină încă' })).toBeVisible();

  await page.goto(first);
  await page.getByRole('button', { name: 'Continuă' }).click();
  await expect(page.getByRole('heading', { name: 'Linkul nu mai este bun' })).toBeVisible();
});

test('ends every session with a new password', async ({ page, otherDevice, shop, mailbox }) => {
  const { email } = shop.owner;
  await signIn(otherDevice, shop.owner);
  await page.goto('/sign-in');
  await page.getByRole('link', { name: 'Ai uitat parola?' }).click();
  await expect(page.getByRole('heading', { name: 'Ai uitat parola?' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Trimite linkul' }).click();
  await expect(page.getByRole('main')).toContainText(`Dacă există un cont cu adresa ${email}`);

  const password = randomUUID();
  await page.goto(await mailbox.nextLinkTo(email));
  await page.getByLabel('Parola nouă').fill(password);
  await page.getByRole('button', { name: 'Schimbă parola' }).click();
  await expect(page.getByRole('status')).toContainText('Parola este schimbată.');
  await fillSignIn(page, email, password);
  await page.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(page.getByRole('heading', { name: 'Mașini' })).toBeVisible();

  await otherDevice.getByRole('link', { name: 'Lucrări', exact: true }).click();
  await expect(otherDevice.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
});

test('invites a mechanic, who joins from another device', async ({
  page,
  otherDevice,
  shop,
  mailbox,
}) => {
  const email = `${randomUUID()}@example.test`;
  const password = randomUUID();
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Echipă' }).click();
  await page.getByRole('link', { name: 'Invită un coleg' }).click();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('radio', { name: 'Mecanic' }).check();
  await page.getByRole('button', { name: 'Trimite invitația' }).click();
  await expect(page.getByRole('heading', { name: 'Invitații trimise' })).toBeVisible();

  await otherDevice.goto(await mailbox.nextLinkTo(email));
  await otherDevice.getByRole('button', { name: 'Vezi invitația' }).click();
  await expect(otherDevice.getByRole('heading', { level: 1 })).toContainText(shop.name);
  await expect(otherDevice.getByRole('definition').filter({ hasText: 'Mecanic' })).toBeVisible();
  await otherDevice.getByRole('textbox', { name: 'Numele tău' }).fill('Gabriel Îngeraș');
  await otherDevice.getByLabel('Parolă', { exact: true }).fill(password);
  await otherDevice.getByRole('button', { name: 'Creează contul' }).click();
  await expect(otherDevice.getByRole('status')).toContainText('Contul este creat.');
  await fillSignIn(otherDevice, email, password);
  await otherDevice.getByRole('button', { name: 'Intră în cont' }).click();
  await expect(otherDevice.getByRole('heading', { name: 'Mașini' })).toBeVisible();
  await expect(otherDevice.getByRole('link', { name: 'Echipă' })).toBeHidden();

  await page.reload();
  await expect(page.getByText('Gabriel Îngeraș')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Invitații trimise' })).toBeHidden();
});

test('signs in with another email once it is confirmed', async ({ page, shop, mailbox }) => {
  const email = `${randomUUID()}@example.test`;
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Cont' }).click();
  await page.getByRole('link', { name: 'Schimbă emailul' }).click();
  await page.getByRole('textbox', { name: 'Emailul nou' }).fill(email);
  await page.getByLabel('Parola actuală').fill(shop.owner.password);
  await page.getByRole('button', { name: 'Trimite linkul' }).click();
  await expect(page.getByRole('main')).toContainText(
    `Până atunci intri în cont tot cu ${shop.owner.email}.`,
  );

  await page.goto(await mailbox.nextLinkTo(email));
  await page.getByRole('button', { name: 'Continuă' }).click();
  // Whoever got this email by mistake has to see whose account it is, and cannot confirm it.
  await expect(page.getByRole('main')).toContainText('Nu îți creezi un cont aici.');
  await expect(page.getByRole('definition').filter({ hasText: shop.name })).toBeVisible();
  const password = page.getByLabel('Parola contului tău din acest service');
  await password.fill('a stranger does not know it');
  await page.getByRole('button', { name: 'Confirmă emailul' }).click();
  await expect(page.getByText('Parola nu este corectă.')).toBeVisible();
  await password.fill(shop.owner.password);
  await page.getByRole('button', { name: 'Confirmă emailul' }).click();
  await expect(page.getByRole('heading', { name: 'Emailul este schimbat' })).toBeVisible();
  await page.getByRole('link', { name: 'Mergi la Cont' }).click();
  await expect(page.getByRole('definition').filter({ hasText: email })).toBeVisible();
  await page.getByRole('button', { name: 'Ieși din cont' }).click();
  await expect(page.getByRole('heading', { name: 'Intră în cont' })).toBeVisible();
  await signIn(page, { ...shop.owner, email });
});
