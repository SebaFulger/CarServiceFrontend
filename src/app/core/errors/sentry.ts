import { BrowserClient, defaultStackParser, makeFetchTransport } from '@sentry/browser';
import type { ErrorEvent, StackFrame } from '@sentry/browser';

/** The address of a script as the build names it, up to the end of the name. On an iPhone the app has its own scheme. */
const OWN_SCRIPT = /^(?:https?|capacitor):\/\/[^/]+\/[\w-]+-[A-Z0-9]{8}\.js/;

let client: BrowserClient | undefined;

export function report(error: unknown, { content: dsn, dataset }: HTMLMetaElement): void {
  client ??= new BrowserClient({
    dsn,
    environment: dataset['environment'],
    release: dataset['release'],
    integrations: [],
    // Otherwise Sentry notes the address that a report comes from.
    dataCollection: { userInfo: false },
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    sendClientReports: false,
    beforeSend: onlyWhere,
  });
  client.captureException(error);
}

/**
 * Messages can quote what people typed, so a report is built from what it may hold. Without a line of our
 * own it is not sent, because it could not say where to look: a page that was not downloaded, a request
 * that failed, a browser extension.
 */
function onlyWhere(event: ErrorEvent): ErrorEvent | null {
  const { event_id, timestamp, platform, release, environment, exception } = event;
  const values = exception?.values?.map(({ type, stacktrace }) => ({
    type,
    stacktrace: { frames: stacktrace?.frames?.flatMap(ownFrame) },
  }));
  return values?.some(({ stacktrace }) => stacktrace.frames?.length)
    ? {
        type: undefined,
        event_id,
        timestamp,
        platform,
        release,
        environment,
        exception: { values },
      }
    : null;
}

/** A line of the message can pass for a line of the stack, and the address of a page has an id in it. */
function ownFrame({ filename = '', function: name, lineno, colno }: StackFrame): StackFrame[] {
  const script = OWN_SCRIPT.exec(filename)?.[0];
  return script === undefined ? [] : [{ filename: script, function: name, lineno, colno }];
}
