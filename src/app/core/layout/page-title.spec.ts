import { screen, waitFor } from '@testing-library/dom';
import { nextRequest } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { VEHICLE } from '../../../testing/records';

describe('PageTitle', () => {
  it('names the tab after the next page, not after the car that was open before', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
    await waitFor(() => {
      expect(document.title).toBe('CJ 12 STF · Dacia Logan MCV · CarService');
    });

    await user.click(screen.getByRole('link', { name: 'Lucrări' }));

    await waitFor(() => {
      expect(document.title).toBe('Lucrări · CarService');
    });
  });
});
