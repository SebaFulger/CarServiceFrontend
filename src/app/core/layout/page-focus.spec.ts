import { screen, waitFor } from '@testing-library/dom';
import { nextRequest, refuse } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { NO_RECORDS, NO_VEHICLES, pageOf, RECORD, VEHICLE } from '../../../testing/records';

const VEHICLES = '/api/v1/vehicles';
const RECORDS = '/api/v1/service-records';

describe('PageFocus', () => {
  async function expectHeadingToHaveFocus(): Promise<void> {
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });
  }

  it('moves to the heading when "try again" makes way for the data', async () => {
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    refuse(await nextRequest('GET', VEHICLES), 500, 'INTERNAL_ERROR');

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));

    await screen.findByRole('table');
    await expectHeadingToHaveFocus();
  });

  it.each([
    {
      list: '/vehicles',
      url: VEHICLES,
      button: 'Arată toate mașinile',
      none: NO_VEHICLES,
      all: pageOf([VEHICLE]),
    },
    {
      list: '/service-records',
      url: RECORDS,
      button: 'Arată toate lucrările',
      none: NO_RECORDS,
      all: pageOf([RECORD]),
    },
  ])('moves to the heading when "$button" makes way for the list', async (search) => {
    const user = await openApp(search.list, { as: 'MECHANIC' });
    (await nextRequest('GET', search.url)).flush(search.all);
    await user.type(await screen.findByRole('searchbox'), 'tesla{Enter}');
    (await nextRequest('GET', search.url)).flush(search.none);

    await user.click(await screen.findByRole('button', { name: search.button }));
    (await nextRequest('GET', search.url)).flush(search.all);

    await screen.findByRole('table');
    await expectHeadingToHaveFocus();
  });
});
