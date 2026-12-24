import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp } from '../../../testing/open-app';
import { NO_RECORDS, NO_VEHICLES, pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { Role } from '../../core/api/models';

const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';
const RECORDS = '/api/v1/service-records';

describe('VehicleSheet', () => {
  async function open(as: Role, records = pageOf([RECORD])) {
    const user = await openApp('/vehicles/vehicle-logan', { as });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    const history = await nextRequest('GET', RECORDS);
    expect(history.request.params.get('vehicleId')).toBe('vehicle-logan');
    history.flush(records);
    await screen.findByRole('heading', { name: 'Dacia Logan MCV' });
    return user;
  }

  it.each([
    ['0744 118 203 / 0264 555 018', 'tel:0744118203'],
    ['0264/555.018', 'tel:0264555018'],
    ['+40 744 118 203', 'tel:+40744118203'],
    ['0744/118/203', 'tel:0744118203'],
    ['/0744118203', 'tel:0744118203'],
    ['0264/555018/0744118203', 'tel:0264555018'],
    ['+40 (0)744 118 203', 'tel:+40744118203'],
    ['(+40)(0)744 118 203 / 0264 555 018', 'tel:+40744118203'],
    ['(0744) 118 203', 'tel:0744118203'],
  ])('calls the first number of "%s"', async (customerPhone, link) => {
    await openApp('/vehicles/vehicle-logan', { as: 'READ_ONLY' });
    (await nextRequest('GET', VEHICLE_URL)).flush({ ...VEHICLE, customerPhone });

    const call = await screen.findByRole('link', { name: customerPhone });
    expect(call.getAttribute('href')).toBe(link);
  });

  it('shows the car, a number to call and the work done', async () => {
    await open('OWNER');

    expect(screen.getByText('UU1KSD0A658123456')).toBeTruthy();
    expect(screen.getByRole('link', { name: '0744 118 203' }).getAttribute('href')).toBe(
      'tel:0744118203',
    );
    const work = await screen.findByRole('link', { name: 'Schimb ulei și filtre' });
    expect(work.getAttribute('href')).toBe('/service-records/record-oil');
    expect(screen.getByText('18 dec. 2026')).toBeTruthy();
    expect(screen.getByText('1 lucrare')).toBeTruthy();
    await waitFor(() => {
      expect(document.title).toBe('CJ 12 STF · Dacia Logan MCV · CarService');
    });
  });

  it('says so when there is no work yet', async () => {
    await open('MECHANIC', NO_RECORDS);

    expect(await screen.findByText(/Nicio lucrare încă/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Lucrare nouă' }).getAttribute('href')).toBe(
      '/vehicles/vehicle-logan/service-records/new',
    );
  });

  it('turns the pages of a long history and keeps the car in place', async () => {
    const user = await open('OWNER', pageOf([RECORD], { totalItems: 27 }));

    await user.click(await screen.findByRole('button', { name: 'Pagina următoare' }));

    const next = await nextRequest('GET', RECORDS);
    expect(queryOf(next)).toMatchObject({ vehicleId: 'vehicle-logan', page: '1' });
    expect(address()).toBe('/vehicles/vehicle-logan?page=2');
    next.flush(pageOf([{ ...RECORD, description: 'Prima revizie' }], { page: 1, totalItems: 27 }));
    expect(await screen.findByText('Prima revizie')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Dacia Logan MCV' })).toBeTruthy();
  });

  it('goes back a page after the only work order on the last one was deleted', async () => {
    await openApp('/vehicles/vehicle-logan?page=2', { as: 'OWNER' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    (await nextRequest('GET', RECORDS)).flush(pageOf([], { page: 1, totalItems: 20 }));

    const first = await nextRequest('GET', RECORDS);
    expect(queryOf(first)).toMatchObject({ page: '0' });
    first.flush(pageOf([RECORD], { totalItems: 20 }));
    expect(await screen.findByRole('link', { name: 'Schimb ulei și filtre' })).toBeTruthy();
    expect(address()).toBe('/vehicles/vehicle-logan');
  });

  it('keeps the car on the screen when only the history fails to load', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'OWNER' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    loseConnection(await nextRequest('GET', RECORDS));

    await screen.findByRole('alert');
    expect(screen.getByRole('heading', { name: 'Dacia Logan MCV' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', RECORDS)).flush(pageOf([RECORD]));

    expect(await screen.findByText('Schimb ulei și filtre')).toBeTruthy();
  });

  it.each<[Role, string[]]>([
    ['OWNER', ['Lucrare nouă', 'Modifică mașina', 'Șterge mașina']],
    ['MECHANIC', ['Lucrare nouă', 'Modifică mașina']],
    ['READ_ONLY', []],
  ])('offers a %s only what they may do', async (role, expected) => {
    await open(role);

    const offered = ['Lucrare nouă', 'Modifică mașina', 'Șterge mașina'].filter(
      (name) => screen.queryByRole('link', { name }) ?? screen.queryByRole('button', { name }),
    );
    expect(offered).toEqual(expected);
  });

  it('deletes the vehicle after naming what goes with it', async () => {
    const user = await open('OWNER', pageOf([RECORD], { totalItems: 21 }));

    await user.click(screen.getByRole('button', { name: 'Șterge mașina' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Ștergi mașina CJ 12 STF?' });
    expect(dialog.textContent).toContain('Se șterge și istoricul ei, adică 21 de lucrări.');
    await user.click(within(dialog).getByRole('button', { name: 'Șterge mașina' }));

    (await nextRequest('DELETE', VEHICLE_URL)).flush(null);
    (await nextRequest('GET', '/api/v1/vehicles')).flush(NO_VEHICLES);
    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe('Mașina CJ 12 STF a fost ștearsă.');
    });
  });

  it('keeps the vehicle when the question is answered with no', async () => {
    const user = await open('OWNER');

    await user.click(screen.getByRole('button', { name: 'Șterge mașina' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(address()).toBe('/vehicles/vehicle-logan');
  });

  it('explains why the vehicle could not be deleted', async () => {
    const user = await open('OWNER');
    await user.click(screen.getByRole('button', { name: 'Șterge mașina' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Șterge mașina' }));

    refuse(await nextRequest('DELETE', VEHICLE_URL), 403, 'FORBIDDEN');

    expect((await screen.findByRole('alert')).textContent).toContain('Rolul tău nu îți permite');
    expect(screen.getByRole('heading', { name: 'Dacia Logan MCV' })).toBeTruthy();
  });

  it('puts the same actions in a menu on a phone', async () => {
    usePhone();
    const user = await open('MECHANIC');

    await user.click(screen.getByRole('button', { name: 'Mai multe acțiuni' }));
    const menu = await screen.findByRole('dialog');
    expect(within(menu).queryByRole('button', { name: 'Șterge mașina' })).toBeNull();
    await user.click(within(menu).getByRole('button', { name: 'Modifică mașina' }));

    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan/edit');
    });
  });

  it('says that a deleted vehicle is gone, without an offer to try again', async () => {
    await openApp('/vehicles/vehicle-logan', { as: 'OWNER' });
    refuse(await nextRequest('GET', VEHICLE_URL), 404, 'VEHICLE_NOT_FOUND');

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Mașina nu există sau a fost ștearsă.',
    );
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Înapoi la Mașini' })).toBeTruthy();
  });

  it('goes back to the search it was opened from', async () => {
    const user = await openApp('/vehicles?q=logan', { as: 'OWNER' });
    (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([VEHICLE]));
    await user.click(await screen.findByText('Dacia Logan MCV'));
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    expect(address()).toBe('/vehicles/vehicle-logan');

    await user.click(screen.getByRole('link', { name: 'Înapoi la Mașini' }));

    await waitFor(() => {
      expect(address()).toBe('/vehicles?q=logan');
    });
  });
});
