import { screen } from '@testing-library/dom';
import { nextRequest, queryOf } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { pageOf, RECORD, VEHICLE } from '../../../testing/records';

/** Nothing in the app writes a parameter twice, but anyone can edit an address or put one together. */
describe('an address that names a parameter twice', () => {
  it('searches for the first text', async () => {
    await openApp('/vehicles?q=dacia&q=golf&page=2&page=3', { as: 'MECHANIC' });

    const search = await nextRequest('GET', '/api/v1/vehicles');
    expect(queryOf(search)).toMatchObject({ q: 'dacia', page: '1' });
    search.flush(pageOf([VEHICLE], { page: 1, totalItems: 21 }));
    expect(await screen.findByRole('table')).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('dacia');
  });

  it('filters the work by the first of each', async () => {
    const query = 'from=2026-12-01&from=2026-12-02&mechanicId=user-vlad&mechanicId=user-ioana';
    await openApp(`/service-records?${query}`, { as: 'READ_ONLY' });

    const search = await nextRequest('GET', '/api/v1/service-records');
    expect(queryOf(search)).toMatchObject({ from: '2026-12-01', mechanicId: 'user-vlad' });
    search.flush(pageOf([RECORD]));
    expect(await screen.findByRole('table')).toBeTruthy();
  });

  it('starts a new car with the first plate', async () => {
    await openApp('/vehicles/new?plate=CJ77ABC&plate=B1', { as: 'MECHANIC' });

    const plate = await screen.findByLabelText<HTMLInputElement>('Număr de înmatriculare');
    expect(plate.value).toBe('CJ77ABC');
  });
});
