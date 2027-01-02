import { randomUUID } from 'node:crypto';
import { APIRequestContext, test as base, BrowserContext, expect, Page } from '@playwright/test';
import { Admin, createAdmin } from './admin';
import { Mailbox } from './mailbox';
import { Records } from './records';

export { expect };

export interface Person {
  readonly fullName: string;
  readonly email: string;
  readonly password: string;
}

export interface Shop {
  readonly name: string;
  readonly owner: Person;
}

interface Fixtures {
  readonly mailbox: Mailbox;
  /** A shop that no other test knows. */
  readonly shop: Shop;
  /** For what the shop has before the test begins. */
  readonly records: Records;
  readonly otherShop: Shop;
  /** Works in the first shop. */
  readonly mechanic: Person;
  /** Runs the platform, and has no part in any shop. */
  readonly admin: Admin;
  /** A page in another browser, like the phone of a colleague. */
  readonly otherDevice: Page;
  readonly noHiddenErrors: undefined;
}

export async function openShop(
  request: APIRequestContext,
  mailbox: Mailbox,
  owner: string,
  { name, language }: { readonly name?: string; readonly language: 'RO' | 'EN' } = {
    language: 'RO',
  },
): Promise<Shop> {
  const id = randomUUID();
  const shop = {
    name: name ?? `Service ${id}`,
    owner: { fullName: owner, email: `${id}@example.test`, password: randomUUID() },
  };
  const asked = await request.post('/api/v1/auth/register', {
    data: { email: shop.owner.email, language },
  });
  expect(
    asked.status(),
    'Registering a shop. 429 means that the stack runs without e2e/compose.yaml.',
  ).toBe(202);
  const [, token] = (await mailbox.nextLinkTo(shop.owner.email)).split('#');
  const { fullName, password } = shop.owner;
  const confirmed = await request.post('/api/v1/auth/register/confirm', {
    data: { token, shopName: shop.name, fullName, password, language },
  });
  expect(confirmed.status(), 'Confirming the registration').toBe(204);
  return shop;
}

export async function hireMechanic(
  request: APIRequestContext,
  mailbox: Mailbox,
  records: Records,
  fullName: string,
): Promise<Person> {
  const email = `${randomUUID()}@example.test`;
  const password = randomUUID();
  await records.send('POST', '/invitations', { email, role: 'MECHANIC' });
  const [, token] = (await mailbox.nextLinkTo(email)).split('#');
  const accepted = await request.post('/api/v1/auth/invitations/accept', {
    data: { token, fullName, password },
  });
  expect(accepted.status(), 'Accepting the invitation').toBe(204);
  return { fullName, email, password };
}

export const test = base.extend<Fixtures>({
  mailbox: async ({ request }, use) => {
    await use(new Mailbox(request));
  },

  shop: async ({ request, mailbox }, use) => {
    await use(await openShop(request, mailbox, 'Ana Țurcanu'));
  },

  records: async ({ request, shop }, use) => {
    await use(new Records(request, shop.owner));
  },

  otherShop: async ({ request, mailbox }, use) => {
    await use(await openShop(request, mailbox, 'Vlad Câmpean'));
  },

  mechanic: async ({ request, mailbox, records }, use) => {
    await use(await hireMechanic(request, mailbox, records, 'Mihai Ionescu'));
  },

  // Playwright wants to see which fixtures this one uses, and it uses none.
  admin: async ({}, use) => {
    await use(await createAdmin());
  },

  otherDevice: async ({ browser }, use) => {
    const context = await browser.newContext();
    await use(await context.newPage());
    await context.close();
  },

  /**
   * Fails a test for what a person would not notice, in every window it opens. Do not take screenshots: for them
   * Playwright adds an empty style element to the page, and in WebKit that violates the content security policy.
   */
  noHiddenErrors: [
    async ({ browser }, use) => {
      const errors: string[] = [];
      const watch = (context: BrowserContext) => {
        // A violation of the content security policy is an error in the console too.
        context.on('console', (message) => {
          // Browsers also report every refused request here. Those are judged by their status below.
          if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
            errors.push(`console: ${message.text()}`);
          }
        });
        context.on('weberror', (error) => errors.push(`uncaught: ${error.error().message}`));
        context.on('response', (response) => {
          const allowed = new URL(response.url()).pathname.startsWith('/api/') ? 499 : 399;
          if (response.status() > allowed) {
            errors.push(`${response.status()}: ${response.url()}`);
          }
        });
      };
      browser.on('context', watch);
      await use(undefined);
      browser.off('context', watch);
      expect(errors, 'Errors that the person did not see').toEqual([]);
    },
    { auto: true },
  ],
});
