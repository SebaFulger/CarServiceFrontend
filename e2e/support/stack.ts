import { setTimeout } from 'node:timers/promises';

export const SITE = process.env['E2E_URL'] ?? 'http://localhost:8480';
export const MAILBOX = process.env['E2E_MAIL_URL'] ?? 'http://localhost:8425';
/** Where WebKit is, if it runs in the container of webkit.sh. */
export const WEBKIT = process.env['E2E_WEBKIT'];
/** The same site as a server has it. Needs speed/compose.yaml. */
export const SECURE_SITE = process.env['E2E_SECURE_URL'] ?? 'https://carservice.localhost:8443';
/** How many times faster this machine is than a mid-range phone. Given only for the tests in speed/, see README.md. */
export const SLOWDOWN = Number(process.env['E2E_SLOWDOWN']);

/** Runs once before all tests, so that a missing stack is one clear message and not a failure of every test. */
export default async function requireStack(): Promise<void> {
  await requireAnswer('CarService', new URL('/api/v1/auth/csrf', SITE), 'E2E_URL');
  await requireAnswer('Mailpit', new URL('/livez', MAILBOX), 'E2E_MAIL_URL');
  if (process.platform === 'darwin' && WEBKIT === undefined) {
    process.stdout.write(
      'Chromium only. On a Mac, WebKit runs in a container: npm run e2e:webkit\n',
    );
  }
}

async function requireAnswer(name: string, address: URL, variable: string): Promise<void> {
  const answer = await ask(address, Date.now() + 15_000);
  if (!answer?.ok) {
    throw new Error(
      `No ${name} at ${address.origin}: ${answer ? `it answered ${answer.status}` : 'nothing answered'}. ` +
        `Start the stack as described in README.md, or set ${variable} to where it runs.`,
    );
  }
}

/** nginx answers 502 for up to ten seconds after the API has started again. */
async function ask(address: URL, deadline: number): Promise<Response | undefined> {
  const answer = await fetch(address).catch(() => undefined);
  if (answer?.status !== 502 || Date.now() > deadline) {
    return answer;
  }
  await setTimeout(500);
  return ask(address, deadline);
}
