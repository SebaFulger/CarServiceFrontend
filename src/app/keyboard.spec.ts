import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, currentUser, nextRequest, sessionOf } from '../testing/api';
import { address, openApp, typeAlong } from '../testing/open-app';
import { NO_RECORDS, pageOf, RECORD, TEAM, VEHICLE } from '../testing/records';

const VEHICLES = '/api/v1/vehicles';
const RECORDS = '/api/v1/service-records';

describe('without a mouse', () => {
  let user: UserEvent;

  /** Goes on with Tab from wherever the focus is, so a lost focus costs too many steps. */
  async function tabTo(target: HTMLElement, atMost = 20): Promise<void> {
    for (let step = 0; step < atMost && document.activeElement !== target; step++) {
      await user.tab();
    }
    expect(document.activeElement).toBe(target);
  }

  async function expectFocus(find: () => HTMLElement): Promise<void> {
    await waitFor(() => {
      expect(document.activeElement).toBe(find());
    });
  }

  const heading = (name: string) => () => screen.getByRole('heading', { level: 1, name });

  it('someone can sign in, find a car, record work on it and delete it again', async () => {
    user = await openApp('/sign-in');
    await tabTo(await screen.findByLabelText('Email'));
    await user.keyboard('ioana@atelier-nord.test{Tab}parola{Enter}');
    (await nextRequest('POST', '/api/v1/auth/login')).flush(sessionOf(currentUser('OWNER')));

    await nextRequest('GET', '/api/v1/today');
    // The two lists of open jobs. The list further down has the same address.
    TestBed.inject(HttpTestingController).match(({ url }) => url === RECORDS);
    await expectFocus(() => screen.getByRole('heading', { level: 1 }));
    await tabTo(screen.getByRole('link', { name: 'Mașini' }));
    await user.keyboard('{Enter}');
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    await expectFocus(heading('Mașini'));
    await tabTo(await screen.findByRole('searchbox'));
    await user.keyboard('logan{Enter}');
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    await tabTo(await screen.findByRole('link', { name: 'CJ 12 STF' }));
    await user.keyboard('{Enter}');
    (await nextRequest('GET', `${VEHICLES}/vehicle-logan`)).flush(VEHICLE);
    (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
    await expectFocus(heading('Fișa mașinii'));

    screen.getByRole('link', { name: 'Lucrări' }).focus();
    await user.keyboard('{Enter}');
    (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
    (await nextRequest('GET', '/api/v1/users')).flush(TEAM);
    await expectFocus(heading('Lucrări'));
    await tabTo(screen.getByRole('link', { name: 'Lucrare nouă' }));
    await user.keyboard('{Enter}');
    (await nextRequest('GET', '/api/v1/users')).flush(TEAM);
    await expectFocus(heading('Lucrare nouă'));

    await tabTo(screen.getByRole('combobox', { name: 'Mașina' }));
    await user.keyboard('{ArrowDown}');
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    await screen.findByRole('option', { name: /CJ 12 STF/ });
    await user.keyboard('{ArrowDown}{Enter}');
    await expectFocus(() => screen.getByRole('button', { name: 'Schimbă' }));
    // What the page asks before it can warn of a mileage that is too low.
    (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
    (await nextRequest('GET', `${VEHICLES}/vehicle-logan`)).flush(VEHICLE);
    await tabTo(screen.getByLabelText('Kilometraj'));
    await user.keyboard('142380');
    await tabTo(screen.getByLabelText('Ce s-a lucrat'));
    await user.keyboard('Schimb ulei{Enter}și filtre');
    await tabTo(screen.getByRole('button', { name: 'Adaugă manoperă' }));
    await user.keyboard('{Enter}');
    await expectFocus(() => screen.getByLabelText('Descriere'));
    // Enter goes from field to field, and after the last one to a new line.
    await typeAlong(user, 'Manoperă{Enter}1,5{Enter}150{Enter}Verificare{Enter}{Enter}0');
    await tabTo(screen.getByRole('button', { name: 'Mută rândul 2 mai sus' }));
    await user.keyboard('{Enter}');
    await expectFocus(() => screen.getByRole('button', { name: 'Mută rândul 1 mai sus' }));
    await tabTo(screen.getByRole('button', { name: 'Șterge rândul 1' }));
    await user.keyboard('{Enter}');
    await expectFocus(() => screen.getByRole('button', { name: 'Pune înapoi „Verificare”' }));
    await tabTo(screen.getByRole('button', { name: 'Salvează lucrarea' }));
    await user.keyboard('{Enter}');
    const create = await nextRequest('POST', RECORDS);
    expect(bodyOf(create)).toMatchObject({
      vehicleId: 'vehicle-logan',
      mileageKm: 142380,
      description: 'Schimb ulei\nși filtre',
      lines: [{ kind: 'LABOR', description: 'Manoperă', quantity: 1.5, unitPrice: 150 }],
    });
    create.flush(RECORD);

    (await nextRequest('GET', `${RECORDS}/record-oil`)).flush(RECORD);
    await expectFocus(heading('Lucrare'));

    const remove = await screen.findByRole('button', { name: 'Șterge lucrarea' });
    await tabTo(remove);
    await user.keyboard('{Enter}');
    await expectFocus(() => screen.getByRole('button', { name: 'Renunță' }));
    await user.keyboard('{Enter}');
    await expectFocus(() => remove);
    await user.keyboard('{Enter}');
    const question = await screen.findByRole('alertdialog');
    await expectFocus(() => within(question).getByRole('button', { name: 'Renunță' }));
    await tabTo(within(question).getByRole('button', { name: 'Șterge lucrarea' }), 1);
    await user.keyboard('{Enter}');
    (await nextRequest('DELETE', `${RECORDS}/record-oil`)).flush(null);
    (await nextRequest('GET', RECORDS)).flush(NO_RECORDS);
    await expectFocus(heading('Lucrări'));
    expect(address()).toBe('/service-records');
  });
});
