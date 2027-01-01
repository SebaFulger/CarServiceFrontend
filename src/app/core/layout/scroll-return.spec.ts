import { screen, waitFor } from '@testing-library/dom';
import { nextRequest } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { pageOf, VEHICLE } from '../../../testing/records';

const VEHICLES = '/api/v1/vehicles';

describe('ScrollReturn', () => {
  it('opens a new page at the top and returns to the same place in a list', async () => {
    const scrolled = vi.spyOn(window, 'scrollTo');
    const height = vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(3000);
    const position = vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0);
    const user = await openApp('/vehicles', { as: 'OWNER' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));

    position.mockReturnValue(900);
    await user.click(await screen.findByText('Dacia Logan MCV'));
    (await nextRequest('GET', `${VEHICLES}/vehicle-logan`)).flush(VEHICLE);
    await waitFor(() => {
      expect(scrolled).toHaveBeenLastCalledWith({ left: 0, top: 0 });
    });

    height.mockReturnValue(0);
    position.mockReturnValue(0);
    await user.click(screen.getByRole('link', { name: 'Înapoi la Mașini' }));
    const list = await nextRequest('GET', VEHICLES);
    await waitFor(() => {
      expect(scrolled).toHaveBeenLastCalledWith({ left: 0, top: 900, behavior: 'instant' });
    });
    scrolled.mockClear();

    height.mockReturnValue(3000);
    list.flush(pageOf([VEHICLE]));

    await waitFor(() => {
      expect(scrolled).toHaveBeenCalledExactlyOnceWith({ top: 900, behavior: 'instant' });
    });
  });
});
