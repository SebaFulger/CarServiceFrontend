import { BrowserContext } from '@playwright/test';
import { isPdf, textOfPdf } from './pdf';

export const textOf = (content: Buffer) =>
  isPdf(content) ? textOfPdf(content) : content.toString();
/** Phones and plates are written with spaces in some places, and a PDF breaks a line anywhere. */
export const withoutSpaces = (text: string) => text.replace(/\s/g, '');

/** Everything that the server sends to the devices of one shop, as text. */
export class Received {
  private readonly answers: Promise<string>[] = [];

  listenTo(context: BrowserContext): void {
    context.on('response', (response) => {
      const body = response.body().then(
        textOf,
        // A redirect, or a page that was left before the answer was complete.
        () => '',
      );
      this.answers.push(body.then((text) => `${response.url()}\n${text}`));
    });
  }

  add(content: Buffer): void {
    this.answers.push(Promise.resolve(textOf(content)));
  }

  async all(): Promise<string> {
    return (await Promise.all(this.answers)).join('\n');
  }
}
