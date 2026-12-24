import { screen } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { currentUser, nextRequest, refuse, sessionOf } from '../testing/api';
import { address, openApp } from '../testing/open-app';
import { NO_VEHICLES, pageOf, RECORD, VEHICLE } from '../testing/records';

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
    await user.click(await screen.findByRole('button', { name: 'Pleacă fără salvare' }));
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

  it('does not find the search of someone whose session has ended', async () => {
    const user = await openApp('/service-records?q=turcanu&sort=TOTAL', { as: 'MECHANIC' });
    refuse(await nextRequest('GET', RECORDS), 401, 'UNAUTHENTICATED');
    refuse(await nextRequest('POST', '/api/v1/auth/refresh'), 401, 'SESSION_ENDED');
    await signInAsVlad(user);

    (await nextRequest('GET', RECORDS)).flush(pageOf([RECORD]));
    expect(address()).toBe('/service-records?sort=TOTAL');
  });
});
