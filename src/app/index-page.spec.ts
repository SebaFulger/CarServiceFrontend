import { indexPage } from '../testing/files';

/** nginx replaces these names, so they are the same in its configuration. */
describe('index.html', () => {
  it('has a place for the nonce of Ionic and one for that of Angular', async () => {
    const page = await indexPage();

    // Without them the content security policy refuses the styles of dialogs and of our pages.
    const ionic = page.querySelector('meta[name="csp-nonce"]')?.getAttribute('content');
    const angular = page.querySelector('app-root')?.getAttribute('ngCspNonce');
    expect([ionic, angular]).toEqual(['__CSP_NONCE__', '__CSP_NONCE__']);
  });

  it('has a place for the settings of error reports', async () => {
    const settings = (await indexPage()).querySelector('meta[name="error-reports"]');

    expect(settings?.getAttribute('content')).toBe('__SENTRY_DSN__');
    expect(settings?.getAttribute('data-environment')).toBe('__SENTRY_ENVIRONMENT__');
    expect(settings?.getAttribute('data-release')).toBe('__RELEASE__');
  });
});
