import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  closedElsewhere,
  currentUser,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
} from '../testing/api';
import { address, openApp } from '../testing/open-app';
import { NO_VEHICLES, pageOf, RECORD, VEHICLE } from '../testing/records';
import { Overlays } from './core/overlays/overlays';

const RECORDS = '/api/v1/service-records';

async function signInAsVlad(user: UserEvent): Promise<void> {
  await user.type(await screen.findByLabelText('Email'), 'vlad@alt-atelier.test');
  await user.type(screen.getByLabelText('Parolă'), 'parola{Enter}');
  (await nextRequest('POST', '/api/v1/auth/login')).flush(
    sessionOf({ ...currentUser(), id: 'user-vlad', fullName: 'Vlad Rusu' }, 'token-of-vlad'),
  );
}

/** A shared computer in the workshop: one person leaves and the next one signs in on the same page. */
describe('the next person', () => {
  it('sees nothing of the work that someone else was still saving', async () => {
    const user = await openApp('/vehicles/vehicle-logan/service-records/new', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
    await user.type(await screen.findByLabelText('Kilometraj'), '142380');
    await user.type(screen.getByLabelText('Ce s-a lucrat'), 'Schimb ulei');
    await user.type(screen.getByLabelText('Total (lei)'), '640');
    await user.click(screen.getByRole('button', { name: 'Salvează lucrarea' }));
    const slow = await nextRequest('POST', RECORDS);

    await user.click(screen.getByRole('link', { name: /^Cont/ }));
    await user.click(await screen.findByRole('button', { name: 'Pleacă' }));
    await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));
    (await nextRequest('POST', '/api/v1/auth/logout')).flush(null);
    await signInAsVlad(user);
    (await nextRequest('GET', '/api/v1/vehicles')).flush(NO_VEHICLES);
    slow.flush(RECORD);

    // It would say which car the work was for.
    await new Promise((shown) => setTimeout(shown, 300));
    expect(document.querySelector('ion-toast')?.message).toBeUndefined();
    expect(address()).toBe('/vehicles');
  });

  it('is not told what the last one has saved', async () => {
    const user = await openApp('/service-records/record-oil', { as: 'OWNER' });
    (await nextRequest('GET', `${RECORDS}/record-oil`)).flush(RECORD);
    await user.click(await screen.findByRole('button', { name: 'Șterge lucrarea' }));
    const question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Șterge lucrarea' }));
    (await nextRequest('DELETE', `${RECORDS}/record-oil`)).flush(null);
    await waitFor(() => {
      expect(document.querySelector('ion-toast')).not.toBeNull();
    });

    new BroadcastChannel('carservice.session').postMessage(closedElsewhere('ended'));

    await screen.findByRole('heading', { name: 'Intră în cont' });
    // Left alone it would stay for five seconds.
    await waitFor(
      () => {
        expect(document.querySelector('ion-toast')).toBeNull();
      },
      { timeout: 2000 },
    );
  });

  it('is not told either if the message was only on its way', async () => {
    await openApp('/vehicles', { as: 'MECHANIC' });
    await screen.findByRole('heading', { level: 1, name: 'Mașini' });

    const message = TestBed.inject(Overlays).notify('Mașina CJ 12 STF a fost salvată.');
    new BroadcastChannel('carservice.session').postMessage(closedElsewhere('ended'));
    await message;

    expect(document.querySelector('ion-toast')).toBeNull();
  });

  it('does not find the search of someone whose session has ended', async () => {
    const user = await openApp('/service-records?sort=TOTAL', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORDS)).flush(pageOf([RECORD]));
    await user.type(await screen.findByRole('searchbox'), 'turcanu{Enter}');
    refuse(await nextRequest('GET', RECORDS), 401, 'UNAUTHENTICATED');
    refuse(await nextRequest('POST', '/api/v1/auth/refresh'), 401, 'SESSION_ENDED');
    await signInAsVlad(user);

    const list = await nextRequest('GET', RECORDS);
    expect(queryOf(list)).not.toHaveProperty('q');
    expect(address()).toBe('/service-records?sort=TOTAL');
    expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('');
  });
});
