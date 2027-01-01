import { APIRequestContext, expect } from '@playwright/test';
import { MAILBOX } from './stack';

export interface Email {
  readonly from: string;
  readonly subject: string;
  readonly text: string;
}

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

  /** Everything that has arrived at an address so far, the newest first. */
  async allTo(address: string): Promise<Email[]> {
    const found = await this.request.get(`${MAILBOX}/api/v1/search`, {
      params: { query: `to:"${address}"` },
    });
    const { messages } = (await found.json()) as { messages: { ID: string }[] };
    return Promise.all(
      messages.map(async ({ ID }) => {
        const email = await this.request.get(`${MAILBOX}/api/v1/message/${ID}`);
        const { From, Subject, Text } = (await email.json()) as {
          From: { Name: string };
          Subject: string;
          Text: string;
        };
        return { from: From.Name, subject: Subject, text: Text.replaceAll('\r', '') };
      }),
    );
  }
}
