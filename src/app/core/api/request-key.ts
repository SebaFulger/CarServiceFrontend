import { firstValueFrom, Observable } from 'rxjs';

/**
 * The server does what comes with the same key only once, and answers a repeat with what it made the first time
 * (ADR 0017).
 */
export function onlyOnce(key: string): { readonly 'Idempotency-Key': string } {
  return { 'Idempotency-Key': key };
}

/** `crypto.randomUUID` does the same, but a phone that opens the development server by IP address lacks it. */
export function newRequestKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return [...bytes]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
    .replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

/**
 * What a form sends, however often it takes until it is saved. The answer to an earlier attempt may have been lost,
 * so the same request keeps its key. One that was changed since gets its own: the server does not look at what a
 * repeat says, and would answer with the old text as if the new one were saved.
 */
export class Repeatable<Body> {
  private readonly keys = new Map<string, string>();

  async send<Answer>(
    body: Body,
    request: (body: Body, key: string) => Observable<Answer>,
  ): Promise<Answer> {
    const content = JSON.stringify(body);
    const key = this.keys.get(content) ?? newRequestKey();
    this.keys.set(content, key);
    const answer = await firstValueFrom(request(body, key));
    this.keys.clear();
    return answer;
  }
}
