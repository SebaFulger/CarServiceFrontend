import { screen } from '@testing-library/dom';
import { nextRequest, queryOf } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { pageOf, RECORD, VEHICLE } from '../../../testing/records';

/** Nothing in the app writes a parameter twice, but anyone can edit an address or put one together. */
describe('an address that names a parameter twice', () => {
  it('sorts by the first order', async () => {
    await openApp('/vehicles?sort=YEAR&sort=BRAND&page=2&page=3', { as: 'MECHANIC' });

    const search = await nextRequest('GET', '/api/v1/vehicles');
    expect(queryOf(search)).toMatchObject({ sort: 'YEAR', page: '1' });
    search.flush(pageOf([VEHICLE], { page: 1, totalItems: 21 }));
    expect(await screen.findByRole('table')).toBeTruthy();
  });

  it('filters the work by the first of each', async () => {
    const query = 'from=2026-12-01&from=2026-12-02&mechanicId=user-vlad&mechanicId=user-ioana';
    await openApp(`/service-records?${query}`, { as: 'READ_ONLY' });

    const search = await nextRequest('GET', '/api/v1/service-records');
    expect(queryOf(search)).toMatchObject({ from: '2026-12-01', mechanicId: 'user-vlad' });
    search.flush(pageOf([RECORD]));
    expect(await screen.findByRole('table')).toBeTruthy();
  });
});
