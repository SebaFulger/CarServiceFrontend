import { Route } from '@playwright/test';
import { signIn } from './support/steps';
import { expect, test } from './support/test';

test('leaves the focus where the person was typing when a save fails', async ({ page, shop }) => {
  await signIn(page, shop.owner);
  await page.getByRole('link', { name: 'Adaugă prima mașină' }).click();
  await page.getByRole('textbox', { name: 'Număr de înmatriculare' }).fill('CJ 12 ABC');
  await page.getByRole('textbox', { name: 'Marcă' }).fill('Dacia');
  const model = page.getByRole('textbox', { name: 'Model' });
  await model.fill('Loga');

  // The first save stays on its way until the browser has taken the focus from the disabled field.
  const save = Promise.withResolvers<Route>();
  await page.route('/api/v1/vehicles', save.resolve, { times: 1 });
  await model.press('Enter');
  await expect(page.getByRole('button', { name: 'Se salvează…' })).toBeVisible();
  await expect(model).not.toBeFocused();
  await (await save.promise).abort('connectionfailed');

  await expect(page.getByRole('alert')).toContainText('Legătura s-a întrerupt');
  await expect(model).toBeFocused();
  await page.keyboard.type('n');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Dacia Logan' })).toBeVisible();
});
