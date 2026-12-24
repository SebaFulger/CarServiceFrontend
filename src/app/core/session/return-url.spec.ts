import { safeReturnUrl } from './return-url';

describe('safeReturnUrl', () => {
  it.each(['/vehicles', '/vehicles?q=golf&page=2', '/service-records/42/edit#total'])(
    'keeps the page %s of this app',
    (url) => {
      expect(safeReturnUrl(url)).toBe(url);
    },
  );

  it.each([
    'https://evil.test/vehicles',
    '//evil.test',
    String.raw`/\evil.test`,
    '/\t/evil.test',
    'javascript:alert(1)',
    'vehicles',
    '//',
    '/x/..//evil.test',
    '/',
    '',
    null,
    undefined,
  ])('drops %j', (url) => {
    expect(safeReturnUrl(url)).toBeUndefined();
  });
});
