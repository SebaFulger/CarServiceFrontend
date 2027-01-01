import { HttpErrorResponse } from '@angular/common/http';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { eventually } from '../../../testing/eventually';
import { openApp } from '../../../testing/open-app';
import { ErrorReports } from './error-reports';

const ADDRESS = 'https://key@reports.test/7';

describe('ErrorReports', () => {
  const sent: string[] = [];

  beforeAll(() => {
    // Sentry keeps the first `fetch` it finds, so all tests share one.
    vi.stubGlobal('fetch', (_url: string, { body }: { body: string }) => {
      sent.push(body);
      return Promise.resolve(new Response());
    });
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    document.querySelector('meta[name="error-reports"]')?.remove();
    sent.length = 0;
  });

  /** Opens a page as nginx would serve it, and returns what happens to an error there. */
  async function openWith(address: string): Promise<(error: unknown) => void> {
    const settings = document.createElement('meta');
    settings.name = 'error-reports';
    settings.content = address;
    settings.dataset['environment'] = 'staging';
    settings.dataset['release'] = 'r42-1';
    document.head.append(settings);
    await openApp('/nowhere?q=Popescu');
    await screen.findByRole('heading', { name: 'Pagina nu există' });
    const errorHandler = TestBed.inject(ErrorHandler);
    return (error) => {
      errorHandler.handleError(error);
    };
  }

  function watchLoading() {
    return vi.spyOn(ErrorReports.prototype as unknown as { load(): Promise<unknown> }, 'load');
  }

  function watchConsole() {
    return vi.spyOn(console, 'error').mockReturnValue();
  }

  it.each(['', '__SENTRY_DSN__'])(
    'only logs when the address for reports is "%s"',
    async (none) => {
      const logged = watchConsole();
      const loading = watchLoading();
      const handle = await openWith(none);
      const error = new Error('Popescu');

      handle(error);

      expect(logged).toHaveBeenCalledExactlyOnceWith('ERROR', error);
      expect(loading).not.toHaveBeenCalled();
    },
  );

  it('reports where an error happened and nothing of what it says', async () => {
    const logged = watchConsole();
    const handle = await openWith(ADDRESS);
    const script = 'https://carservice.test/chunk-ABCD2345.js';
    const cause = new TypeError('0744 118 203');
    cause.stack = `TypeError: 0744 118 203\n    at read (${script}:1:9)`;
    const error = new RangeError('CJ12STF', { cause });
    error.stack = [
      'RangeError: CJ12STF',
      'https://carservice.test/vehicles?q=Popescu',
      `    at save (${script}?q=Popescu:3:14)`,
      '    at https://carservice.test/vehicles/4f6c1f9e?q=Popescu:1:2',
      '    at chrome-extension://popescu/content.js:5:6',
      '    at async https://carservice.test/main-ZYXW9876.js:7:8',
    ].join('\n');

    handle(error);

    await eventually(() => {
      expect(sent).toHaveLength(1);
    });
    const id = expect.any(String) as string;
    const sdk = { name: 'sentry.javascript.browser', version: expect.any(String) as string };
    expect(sent[0].split('\n').map((line) => JSON.parse(line) as unknown)).toEqual([
      { event_id: id, sent_at: expect.any(String) as string, sdk },
      { type: 'event' },
      {
        event_id: id,
        timestamp: expect.any(Number) as number,
        platform: 'javascript',
        release: 'r42-1',
        environment: 'staging',
        exception: {
          values: [
            {
              type: 'RangeError',
              stacktrace: {
                frames: [
                  {
                    filename: 'https://carservice.test/main-ZYXW9876.js',
                    function: '?',
                    lineno: 7,
                    colno: 8,
                  },
                  { filename: script, function: 'save', lineno: 3, colno: 14 },
                ],
              },
            },
          ],
        },
        sdk: {
          ...sdk,
          integrations: [],
          packages: [{ name: 'npm:@sentry/browser', version: sdk.version }],
          settings: { infer_ip: 'never' },
        },
      },
    ]);
    expect(logged).toHaveBeenCalledExactlyOnceWith('ERROR', error);
  });

  it('knows the scripts of the app on both kinds of phones', async () => {
    watchConsole();
    const handle = await openWith(ADDRESS);
    const error = new Error();
    error.stack = [
      'save@capacitor://localhost/chunk-ABCD2345.js:3:14',
      'capacitor://localhost/vehicles/4f6c1f9e:1:2',
      'main@https://localhost/main-ZYXW9876.js:7:8',
    ].join('\n');

    handle(error);

    await eventually(() => {
      expect(sent).toHaveLength(1);
    });
    expect([...sent[0].matchAll(/"filename":"([^"]+)"/g)].map(([, name]) => name)).toEqual([
      'https://localhost/main-ZYXW9876.js',
      'capacitor://localhost/chunk-ABCD2345.js',
    ]);
  });

  it('does not report what has no line of our own code', async () => {
    watchConsole();
    const handle = await openWith(ADDRESS);
    const missing =
      'Failed to fetch dynamically imported module: https://carservice.test/chunk-A.js';
    const download = new TypeError(missing);
    download.stack = `TypeError: ${missing}`;
    const bug = new Error();
    bug.stack = 'Error\n    at https://carservice.test/main-ZYXW9876.js:1:1';

    handle(download);
    handle(new HttpErrorResponse({ status: 500, url: '/api/v1/vehicles?q=Popescu' }));
    handle('Popescu');
    handle(undefined);
    handle(bug);

    await eventually(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]).toContain('main-ZYXW9876.js');
  });

  it('keeps quiet when the report itself fails', async () => {
    const logged = watchConsole();
    const loading = watchLoading().mockRejectedValue(new TypeError('Failed to fetch'));
    const handle = await openWith(ADDRESS);

    handle(new Error('Popescu'));
    await new Promise((resolve) => setTimeout(resolve));

    expect(loading).toHaveBeenCalledOnce();
    expect(logged).toHaveBeenCalledOnce();
  });
});
