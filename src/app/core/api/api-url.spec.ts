import { apiUrl, queryParams } from './api-url';

describe('apiUrl', () => {
  it('does not let an id from the address bar reach another endpoint', () => {
    expect(apiUrl('/vehicles', '../users/me')).toBe('/api/v1/vehicles/..%2Fusers%2Fme');
    expect(apiUrl('/vehicles', 'x?page=2#top')).toBe('/api/v1/vehicles/x%3Fpage%3D2%23top');
  });
});

describe('queryParams', () => {
  it('leaves out what is not set and escapes a phone number with a country code', () => {
    const params = queryParams({ q: '+40 744', from: undefined, page: 0, archived: false });

    expect(params.toString()).toBe('q=%2B40%20744&page=0&archived=false');
  });
});
