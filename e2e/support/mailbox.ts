import { APIRequestContext, expect } from '@playwright/test';
import { MAILBOX } from './stack';

/** What people find in their email. Emails leave every two seconds. */
export class Mailbox {
  private readonly opened = new Set<string>();

  constructor(private readonly request: APIRequestContext) {}

  /** Path and token of the link in the newest email to an address, once there is one that was not opened yet. */
  async nextLinkTo(address: string): Promise<string> {
    let link = '';
    await expect
      .poll(
        async () => {
          const email = await this.request.get(`${MAILBOX}/view/latest.txt`, {
            params: { query: `to:"${address}"` },
          });
          link = /https?:\/\/[^/\s]+(\/\S+#\S+)/.exec(await email.text())?.[1] ?? '';
          return link !== '' && !this.opened.has(link);
        },
        { message: `A new email with a link for ${address}`, timeout: 15_000 },
      )
      .toBe(true);
    this.opened.add(link);
    return link;
  }
}
