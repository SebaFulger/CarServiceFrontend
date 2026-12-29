import { screen, waitFor, within } from '@testing-library/dom';
import { nextRequest, refuse } from '../../../testing/api';
import { address, openApp } from '../../../testing/open-app';
import { NO_RECORDS, pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { Role } from '../../core/api/models';

const RECORDS = '/api/v1/service-records';
const RECORD_URL = `${RECORDS}/record-oil`;
const LONG = {
  ...RECORD,
  description: 'Schimb ulei și filtre\nDe verificat bucșele data viitoare.',
};

describe('ServiceRecordSheet', () => {
  async function open(as: Role) {
    const user = await openApp('/service-records/record-oil', { as });
    (await nextRequest('GET', RECORD_URL)).flush(LONG);
    await screen.findByText('vineri, 18 decembrie 2026');
    return user;
  }

  it('shows the whole work order and leads to the car', async () => {
    await open('READ_ONLY');

    expect(screen.getByText(/De verificat bucșele data viitoare/)).toBeTruthy();
    expect(screen.getByText('142.380 km')).toBeTruthy();
    expect(screen.getByText('Vlad Stănescu')).toBeTruthy();
    expect(screen.getByText('640,00 lei')).toBeTruthy();
    expect(screen.getByRole('link', { name: /CJ 12 STF/ }).getAttribute('href')).toBe(
      '/vehicles/vehicle-logan',
    );
    expect(screen.getByRole('link', { name: 'Ștefan Țurcanu' }).getAttribute('href')).toBe(
      '/customers/customer-stefan',
    );
    expect(document.title).toBe('CJ 12 STF · 18 dec. 2026 · CarService');
  });

  it.each<[Role, string[]]>([
    ['OWNER', ['Modifică lucrarea', 'Șterge lucrarea']],
    ['MECHANIC', ['Modifică lucrarea']],
    ['READ_ONLY', []],
  ])('offers a %s only what they may do', async (role, expected) => {
    await open(role);

    const offered = ['Modifică lucrarea', 'Șterge lucrarea'].filter(
      (name) => screen.queryByRole('link', { name }) ?? screen.queryByRole('button', { name }),
    );
    expect(offered).toEqual(expected);
  });

  it('deletes the work order after naming it', async () => {
    const user = await open('OWNER');

    await user.click(screen.getByRole('button', { name: 'Șterge lucrarea' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Ștergi lucrarea din 18 dec. 2026?',
    });
    expect(dialog.textContent).toContain('Dispare din istoricul mașinii CJ 12 STF.');
    await user.click(within(dialog).getByRole('button', { name: 'Șterge lucrarea' }));

    (await nextRequest('DELETE', RECORD_URL)).flush(null);
    (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
    await waitFor(() => {
      expect(address()).toBe('/service-records');
    });
  });

  it('says so when someone else has already deleted it', async () => {
    const user = await open('OWNER');
    await user.click(screen.getByRole('button', { name: 'Șterge lucrarea' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Șterge lucrarea' }));

    refuse(await nextRequest('DELETE', RECORD_URL), 404, 'SERVICE_RECORD_NOT_FOUND');

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Lucrarea nu există sau a fost ștearsă.',
    );
  });

  it('leads back to the car it was opened from, also after a correction', async () => {
    const user = await openApp('/vehicles', { as: 'OWNER' });
    (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([VEHICLE]));
    await user.click(await screen.findByText('Dacia Logan MCV'));
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
    (await nextRequest('GET', RECORDS)).flush(pageOf([RECORD]));
    await user.click(await screen.findByRole('link', { name: 'Schimb ulei și filtre' }));
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);
    expect(await screen.findByRole('link', { name: 'Înapoi la Fișa mașinii' })).toBeTruthy();

    await user.click(screen.getByRole('link', { name: 'Modifică lucrarea' }));
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);
    await user.click(await screen.findByRole('button', { name: 'Salvează lucrarea' }));
    (await nextRequest('PUT', RECORD_URL)).flush(RECORD);
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);

    await user.click(await screen.findByRole('link', { name: 'Înapoi la Fișa mașinii' }));
    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan');
    });
  });

  it('leads back to the list for someone who opened the address directly', async () => {
    const user = await open('OWNER');

    await user.click(screen.getByRole('link', { name: 'Înapoi la Lucrări' }));

    (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
    expect(address()).toBe('/service-records');
  });
});
