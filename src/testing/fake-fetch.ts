import { getConfig } from '@testing-library/dom';

/** One call of `fetch` that waits for its answer. */
export interface FetchCall {
  readonly method: string;
  readonly url: URL;
  readonly init: RequestInit;
  readonly headers: Headers;
  readonly body: unknown;
  answer(status: number, body?: unknown, headers?: Record<string, string>): void;
  lose(): void;
}

/** Stands in for the network of the admin area, which does not go through the HTTP client of the app. */
export function fakeFetch() {
  const waiting: FetchCall[] = [];
  const all: FetchCall[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    (input, init = {}) =>
      new Promise((resolve, reject) => {
        const call: FetchCall = {
          method: init.method ?? 'GET',
          url: new URL(input as string, 'http://app.test'),
          init,
          headers: new Headers(init.headers),
          body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
          answer: (status, body, headers) => {
            resolve(
              new Response(body === undefined ? null : JSON.stringify(body), {
                status,
                headers: { 'Content-Type': 'application/json', ...headers },
              }),
            );
          },
          lose: () => {
            reject(new TypeError('Failed to fetch'));
          },
        };
        waiting.push(call);
        all.push(call);
      }),
  );
  return {
    all,
    /** Waits until the app has sent this request and hands it over to be answered. */
    next: (method: string, path: string): Promise<FetchCall> =>
      vi.waitFor(
        () => {
          const index = waiting.findIndex(
            ({ method: sent, url }) => sent === method && url.pathname === path,
          );
          expect(index, `${method} ${path}`).toBeGreaterThanOrEqual(0);
          return waiting.splice(index, 1)[0];
        },
        { interval: 5, timeout: getConfig().asyncUtilTimeout },
      ),
  };
}
