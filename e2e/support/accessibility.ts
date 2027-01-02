import AxeBuilder from '@axe-core/playwright';
import { expect, Page } from '@playwright/test';

/** Looks at the page as it is now, in both themes. Goes on after a finding, so one run shows all of them. */
export async function expectAccessible(page: Page): Promise<void> {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
    // Half-way into the fade of a dialog its text is still pale.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter(({ effect }) => effect?.getComputedTiming().iterations !== Infinity)
          .map(({ finished }) => finished.catch(() => undefined)),
      ),
    );
    // A message at the edge of the screen fades in and out, in a tree of its own that the line above does not reach.
    const messages = () =>
      page
        .locator('ion-toast .toast-wrapper')
        .evaluateAll((toasts) => toasts.map((toast) => getComputedStyle(toast).opacity));
    let before: string[];
    let violations: Awaited<ReturnType<AxeBuilder['analyze']>>['violations'];
    do {
      await expect.poll(messages).not.toContainEqual(expect.stringMatching(/^0/));
      before = await messages();
      ({ violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze());
      // One that has begun to leave meanwhile was looked at when it was pale.
    } while ((await messages()).join() !== before.join());
    const found = violations.map(
      ({ id, nodes }) => `${id}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
    );
    expect.soft(found, `${await page.title()}, ${colorScheme}`).toEqual([]);
  }
}
