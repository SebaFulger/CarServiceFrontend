import { screen } from '@testing-library/dom';
import { eventually } from '../../../testing/eventually';
import { nextRequest } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { NO_VEHICLES } from '../../../testing/records';
import { routes } from '../../app.routes';

describe('PreloadWhenSignedIn', () => {
  it('leaves out the pages of a platform admin', async () => {
    const admin = routes.find(({ path }) => path === 'admin');
    const load = vi.spyOn(admin as { loadChildren: () => Promise<unknown> }, 'loadChildren');
    const work = routes
      .flatMap(({ children = [] }) => children)
      .find(({ path }) => path === 'audit-log');
    const last = vi.spyOn(work as { loadComponent: () => Promise<unknown> }, 'loadComponent');
    await openApp('/vehicles', { as: 'OWNER' });

    // The pages come one after the other, and this is the first test that loads them.
    await vi.waitFor(
      () => {
        expect(last).toHaveBeenCalled();
      },
      { timeout: 10_000 },
    );
    expect(load).not.toHaveBeenCalled();
  });

  it('fetches a page again that could not be fetched ahead before', async () => {
    const page = routes
      .flatMap(({ children = [] }) => children)
      .find(({ path }) => path === 'shop');
    const load = vi.spyOn(page as { loadComponent: () => Promise<unknown> }, 'loadComponent');
    load.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/vehicles')).flush(NO_VEHICLES);
    await eventually(() => {
      expect(load).toHaveBeenCalledOnce();
    });

    await user.click(await screen.findByRole('link', { name: 'Lucrări' }));

    await eventually(() => {
      expect(load).toHaveBeenCalledTimes(2);
    });
  });
});
