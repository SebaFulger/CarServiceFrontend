import { screen } from '@testing-library/dom';
import { nextRequest } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { NO_VEHICLES } from '../../../testing/records';
import { routes } from '../../app.routes';

describe('PreloadWhenSignedIn', () => {
  it('fetches a page again that could not be fetched ahead before', async () => {
    const page = routes
      .flatMap(({ children = [] }) => children)
      .find(({ path }) => path === 'shop');
    const load = vi.spyOn(page as { loadComponent: () => Promise<unknown> }, 'loadComponent');
    load.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/vehicles')).flush(NO_VEHICLES);
    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledOnce();
    });

    await user.click(await screen.findByRole('link', { name: 'Lucrări' }));

    await vi.waitFor(() => {
      expect(load).toHaveBeenCalledTimes(2);
    });
  });
});
