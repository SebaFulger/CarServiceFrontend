import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Route } from '@angular/router';
import { screen, waitFor } from '@testing-library/dom';
import { closedElsewhere, currentUser, nextRequest, sessionOf } from '../../../testing/api';
import { address, openApp, reloadApp } from '../../../testing/open-app';
import { pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { routes } from '../../app.routes';

const RECORD_URL = '/api/v1/service-records/record-oil';
const VEHICLES = '/api/v1/vehicles';
const VEHICLE_URL = `${VEHICLES}/vehicle-logan`;
const GOLF = { ...VEHICLE, id: 'vehicle-golf', brand: 'Volkswagen', model: 'Golf' };

describe('Visits', () => {
  async function showList(): Promise<void> {
    (await nextRequest('GET', VEHICLES)).flush(pageOf([GOLF]));
    await screen.findByRole('table');
  }

  it('goes back in the history after a reload instead of adding to it', async () => {
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    await showList();
    await user.click(screen.getByText('Volkswagen Golf'));
    (await nextRequest('GET', `${VEHICLES}/vehicle-golf`)).flush(GOLF);
    await screen.findByRole('heading', { name: 'Volkswagen Golf' });

    await reloadApp('MECHANIC');
    const back = vi.spyOn(TestBed.inject(Location), 'back');
    await user.click(await screen.findByRole('link', { name: 'Înapoi la Mașini' }));

    await showList();
    expect(address()).toBe('/vehicles');
    expect(back).toHaveBeenCalledOnce();
  });

  it('does not mistake a page from before a reload for a newer one', async () => {
    const user = await openApp('/service-records/record-oil', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);
    await user.click(await screen.findByRole('link', { name: /Dacia Logan MCV/ }));
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.click(screen.getByRole('link', { name: 'Mașini' }));
    await showList();

    await reloadApp('MECHANIC');
    await showList();
    await user.click(screen.getByText('Volkswagen Golf'));
    (await nextRequest('GET', `${VEHICLES}/vehicle-golf`)).flush(GOLF);
    await screen.findByRole('heading', { name: 'Volkswagen Golf' });
    TestBed.inject(Location).back();
    await showList();
    TestBed.inject(Location).back();
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    expect(address()).toBe('/vehicles/vehicle-logan');

    await user.click(await screen.findByRole('link', { name: 'Înapoi la Mașini' }));

    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
  });

  it('says that a form is saved, and offers the way back, when the next page cannot be fetched', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await user.click(await screen.findByRole('link', { name: 'Modifică mașina' }));
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await screen.findByLabelText('Model');

    const sheet = routes
      .flatMap(({ children = [] }) => children)
      .find(({ path }) => path === 'vehicles/:id') as Required<Route>;
    const download = vi
      .spyOn(sheet, 'loadComponent')
      .mockRejectedValue(new TypeError('Failed to fetch'));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await reloadApp('MECHANIC');
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    const model = await screen.findByLabelText<HTMLInputElement>('Model');
    await user.type(model, ' II');
    await user.click(screen.getByRole('button', { name: 'Salvează mașina' }));
    (await nextRequest('PUT', VEHICLE_URL)).flush(VEHICLE);

    const back = await screen.findByRole('button', { name: 'Înapoi' });
    expect(screen.getByText('S-a salvat, dar pagina următoare nu s-a deschis.')).toBeTruthy();
    // The form still has the version from before, so a second save would be refused.
    expect(screen.queryByRole('button', { name: 'Salvează mașina' })).toBeNull();
    expect(model.matches(':disabled')).toBe(true);
    expect(address()).toBe('/vehicles/vehicle-logan/edit');

    download.mockRestore();
    await user.click(back);
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    expect(await screen.findByRole('heading', { name: 'Dacia Logan MCV' })).toBeTruthy();
    expect(address()).toBe('/vehicles/vehicle-logan');
  });

  it('does not show the last filters to the next person who signs in', async () => {
    const user = await openApp('/service-records?mechanicId=user-vlad', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/service-records')).flush(pageOf([RECORD]));
    await user.click(await screen.findByRole('link', { name: 'Schimb ulei și filtre' }));
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);
    const back = { name: 'Înapoi la Lucrări' };
    expect((await screen.findByRole('link', back)).getAttribute('href')).toContain('user-vlad');

    new BroadcastChannel('carservice.session').postMessage(closedElsewhere('ended'));
    await user.type(await screen.findByLabelText('Email'), 'vlad@atelier-nord.test');
    await user.type(screen.getByLabelText('Parolă'), 'parola{Enter}');
    (await nextRequest('POST', '/api/v1/auth/login')).flush(
      sessionOf({ ...currentUser('MECHANIC'), id: 'user-vlad' }),
    );
    (await nextRequest('GET', RECORD_URL)).flush(RECORD);

    expect((await screen.findByRole('link', back)).getAttribute('href')).toBe('/service-records');
  });
});
