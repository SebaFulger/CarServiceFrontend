import { APIRequestContext, expect } from '@playwright/test';
import { MAILBOX } from './stack';

/** The token of the link in the newest email to an address. Emails leave every two seconds. */
export async function tokenSentTo(request: APIRequestContext, address: string): Promise<string> {
  let token = '';
  await expect
    .poll(
      async () => {
        const email = await request.get(`${MAILBOX}/view/latest.txt`, {
          params: { query: `to:"${address}"` },
        });
        token = /https?:\S+#(\S+)/.exec(await email.text())?.[1] ?? '';
        return token !== '';
      },
      { message: `An email with a link for ${address}`, timeout: 15_000 },
    )
    .toBe(true);
  return token;
}
