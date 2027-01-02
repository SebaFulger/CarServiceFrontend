import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import {
  closedElsewhere,
  loseConnection,
  nextRequest,
  queryOf,
  refuse,
  sessionOf,
  currentUser,
} from '../../../testing/api';
import { FetchCall, fakeFetch } from '../../../testing/fake-fetch';
import { holdMinutes } from '../../../testing/hold-minutes';
import { holdTimers } from '../../../testing/hold-timers';
import { usePhone } from '../../../testing/media';
import { address, drawn, openApp, textOf } from '../../../testing/open-app';
import { DUE, pageOf, VEHICLE } from '../../../testing/records';
import { ContactChannel, DueItem, DueVehicle, MessageStatus, Role } from '../../core/api/models';

const REMINDERS = '/api/v1/reminders';

describe('whom to call', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-12T08:15:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function open(
    entries: readonly DueVehicle[],
    { as = 'MECHANIC', totalItems }: { as?: Role; totalItems?: number } = {},
  ): Promise<UserEvent> {
    const user = await openApp('/due', { as });
    const request = await nextRequest('GET', REMINDERS);
    expect(queryOf(request)).toEqual({ told: 'false', page: '0', size: '20' });
    request.flush(pageOf(entries, { totalItems }));
    return user;
  }

  describe.each(['desktop', 'phone'])('on a %s', (device) => {
    beforeEach(() => {
      if (device === 'phone') {
        usePhone();
      }
    });

    it('says which car, what it needs, and whom to call', async () => {
      await open([DUE]);

      const plate = await screen.findByText('CJ 12 STF');
      expect(plate.closest('a')?.getAttribute('href')).toBe('/vehicles/vehicle-logan');
      expect(screen.getByText(/Dacia Logan MCV/)).toBeTruthy();
      expect(screen.getAllByRole('listitem').map(textOf)).toEqual(
        expect.arrayContaining([
          'ITP a expirat pe 5 ian. 2027',
          'Schimb ulei la 152.380 km, cam pe 20 ian. 2027',
        ]),
      );
      expect(screen.getByText('Ștefan Țurcanu')).toBeTruthy();
      expect(screen.getByRole('link', { name: '0744 118 203' }).getAttribute('href')).toBe(
        'tel:0744118203',
      );
      expect(screen.getByRole('link', { name: 'Programează CJ 12 STF' }).getAttribute('href')).toBe(
        '/appointments/new?vehicleId=vehicle-logan',
      );
    });

    it('lets others only read', async () => {
      await open([DUE], { as: 'READ_ONLY' });

      await screen.findByText('CJ 12 STF');
      expect(screen.queryByRole('link', { name: /^Programează/ })).toBeNull();
      expect(screen.queryByRole('button', { name: /^Am vorbit/ })).toBeNull();
    });

    it('says so when there is no number to call', async () => {
      await open([{ ...DUE, customer: { id: 'customer-stefan', name: 'Ștefan Țurcanu' } }]);

      expect(await screen.findByText('Fără telefon')).toBeTruthy();
    });
  });

  it.each<[string, Partial<DueItem>, string, boolean]>([
    [
      'on its last day',
      { kind: 'INSURANCE', dueOn: '2027-01-12' },
      'RCA până pe 12 ian. 2027',
      false,
    ],
    [
      'a day later',
      { kind: 'INSURANCE', dueOn: '2027-01-11' },
      'RCA a expirat pe 11 ian. 2027',
      true,
    ],
    [
      'on the road',
      { kind: 'ROAD_TAX', dueOn: '2027-02-01' },
      'Rovinietă până pe 1 feb. 2027',
      false,
    ],
    [
      'work by its months',
      { kind: 'MAINTENANCE', dueOn: '2027-01-14' },
      'Frâne pe 14 ian. 2027',
      false,
    ],
    [
      'work by both',
      { kind: 'MAINTENANCE', dueOn: '2027-01-10', dueKm: 98000 },
      'Frâne la 98.000 km sau pe 10 ian. 2027',
      true,
    ],
  ])('puts it in words: %s', async (_case, item, text, isLate) => {
    const jobTemplate = { id: 'template-brakes', name: 'Frâne' };
    await open([{ ...DUE, due: [{ ...DUE.due[0], jobTemplate, ...item }] }]);

    const row = (await screen.findByText('CJ 12 STF')).closest('tr') ?? document.head;
    const line = within(row).getByRole('listitem');
    expect(textOf(line)).toBe(text);
    expect(line.querySelector('.late') !== null).toBe(isLate);
  });

  it('counts all of them and turns the pages', async () => {
    const user = await open([DUE], { totalItems: 41 });

    expect(await screen.findByText('41 de mașini')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Pagina următoare' }));
    expect(queryOf(await nextRequest('GET', REMINDERS))).toEqual({
      told: 'false',
      page: '1',
      size: '20',
    });
    expect(address()).toBe('/due?page=2');
  });

  it('says so when nobody has to be called', async () => {
    await open([]);

    expect(await screen.findByRole('heading', { name: 'Nimeni de sunat' })).toBeTruthy();
    // Nobody may take the list for all who have to be called.
    expect(
      screen.getByText(/despre acte și lucrări a fost anunțat\. Programările nu sunt aici/),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Vezi calendarul' }).getAttribute('href')).toBe(
      '/calendar',
    );
  });

  it('shows everything that is due on request, also what the customers know', async () => {
    const user = await open([DUE]);
    await user.click(await screen.findByRole('radio', { name: 'Toate' }));

    const all = await nextRequest('GET', REMINDERS);
    expect(queryOf(all)).toEqual({ page: '0', size: '20' });
    expect(address()).toBe('/due?show=all');
    const [paper, oil] = DUE.due;
    const told = (channel: ContactChannel, status: MessageStatus) => ({
      ...{ channel, status, at: '2027-01-11T23:30:00Z' },
    });
    const car = (id: string, due: readonly DueItem[]): DueVehicle => ({
      ...DUE,
      vehicle: { ...DUE.vehicle, id },
      due: [...due],
    });
    all.flush(
      pageOf([
        car('knows', [
          { ...paper, told: told('SMS', 'SENT') },
          { ...oil, told: told('PHONE', 'SENT') },
        ]),
        car('will-know', [{ ...paper, told: told('EMAIL', 'WAITING') }]),
        car('may-know', [{ ...paper, told: told('EMAIL', 'UNKNOWN') }]),
      ]),
    );

    await screen.findByText('Clientul știe, SMS pe 12 ian. 2027.');
    expect(screen.getByText('Clientul știe, telefon pe 12 ian. 2027.')).toBeTruthy();
    expect(screen.getByText('Clientul află pe 12 ian. 2027, prin email.')).toBeTruthy();
    expect(
      screen.getByText('Trimis prin email pe 12 ian. 2027. Nu știm dacă a ajuns. Sună clientul.'),
    ).toBeTruthy();
    // Nobody has to call about what the customer knows.
    expect(screen.getAllByRole('button', { name: /^Am vorbit cu clientul/ })).toHaveLength(1);
  });

  it('does not say that everyone was told when nothing is due', async () => {
    await openApp('/due?show=all', { as: 'MECHANIC' });
    (await nextRequest('GET', REMINDERS)).flush(pageOf([]));

    expect(await screen.findByRole('heading', { name: 'Nicio mașină' })).toBeTruthy();
    expect(screen.queryByText(/a fost anunțat/)).toBeNull();
  });

  it('can be tried again', async () => {
    const user = await openApp('/due', { as: 'MECHANIC' });
    refuse(await nextRequest('GET', REMINDERS), 500, 'INTERNAL_ERROR');
    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', REMINDERS)).flush(pageOf([DUE]));

    expect(await screen.findByText('CJ 12 STF')).toBeTruthy();
  });

  it('is asked for again after a call, and the list stays meanwhile', async () => {
    await open([DUE]);
    await screen.findByText('CJ 12 STF');

    document.dispatchEvent(new Event('visibilitychange'));

    const again = await nextRequest('GET', REMINDERS);
    expect(screen.getByText('CJ 12 STF')).toBeTruthy();
    again.flush(pageOf([]));
    expect(await screen.findByRole('heading', { name: 'Nimeni de sunat' })).toBeTruthy();
  });

  it('is asked for again when a day begins while it lies open, on the page that is shown', async () => {
    const minutes = holdMinutes();
    const user = await open([DUE], { totalItems: 41 });
    await user.click(await screen.findByRole('button', { name: 'Pagina următoare' }));
    (await nextRequest('GET', REMINDERS)).flush(pageOf([DUE], { page: 1, totalItems: 41 }));
    await drawn();
    minutes.pass();
    TestBed.inject(HttpTestingController).verify();

    vi.setSystemTime(new Date('2027-01-12T22:00:30Z'));
    minutes.pass();
    const again = await nextRequest('GET', REMINDERS);
    expect(queryOf(again)).toEqual({ told: 'false', page: '1', size: '20' });
    expect(screen.getByText('CJ 12 STF')).toBeTruthy();
  });

  it('is where someone returns to from a car', async () => {
    const user = await open([DUE]);
    await user.click(await screen.findByText('CJ 12 STF'));
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
    await user.click(await screen.findByRole('link', { name: 'Înapoi la De sunat' }));

    await waitFor(() => {
      expect(address()).toBe('/due');
    });
  });

  describe('after a call', () => {
    const TOLD = '/api/v1/vehicles/vehicle-logan/told';
    const TALKED = 'Am vorbit cu clientul, CJ 12 STF';
    const UNDO = 'Anulează, CJ 12 STF';
    let timers: ReturnType<typeof holdTimers>;

    beforeEach(() => {
      timers = holdTimers(5000);
    });

    afterEach(() => {
      Reflect.deleteProperty(document, 'visibilityState');
    });

    async function openAndNote(): Promise<UserEvent> {
      const user = await open([DUE]);
      await user.click(await screen.findByRole('button', { name: TALKED }));
      await screen.findByRole('button', { name: UNDO });
      return user;
    }

    function expectNothingSent(): void {
      TestBed.inject(HttpTestingController).expectNone(TOLD);
    }

    /** As when another tab or app comes to the front, or this one is closed. */
    function hide(): void {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }

    it('notes it once the time to take it back is over, and then the car goes', async () => {
      await openAndNote();
      expect(screen.getByText('Notat că ai vorbit.')).toBeTruthy();
      expectNothingSent();

      timers.pass();
      const call = await nextRequest('POST', TOLD);
      expect(call.request.body).toBeNull();
      call.flush(null);
      (await nextRequest('GET', REMINDERS)).flush(pageOf([]));

      expect(await screen.findByRole('heading', { name: 'Nimeni de sunat' })).toBeTruthy();
      // The keyboard goes on from the top of the page, and not from nowhere.
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'De sunat' }));
      });
    });

    it('sends nothing if it is taken back', async () => {
      const user = await openAndNote();
      await user.click(screen.getByRole('button', { name: UNDO }));

      const button = await screen.findByRole('button', { name: TALKED });
      expect(document.activeElement).toBe(button);
      timers.pass();
      expectNothingSent();
    });

    it('is not taken back by the second tap of a double tap', async () => {
      const user = await open([DUE]);
      await user.dblClick(await screen.findByRole('button', { name: TALKED }));

      timers.pass();
      await nextRequest('POST', TOLD);
    });

    it('notes it also from another page, and can be taken back after returning', async () => {
      const user = await openAndNote();
      await user.click(screen.getByText('CJ 12 STF'));
      (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
      await user.click(await screen.findByRole('link', { name: 'Înapoi la De sunat' }));
      (await nextRequest('GET', REMINDERS)).flush(pageOf([DUE]));
      expect(await screen.findByRole('button', { name: UNDO })).toBeTruthy();

      await user.click(screen.getByText('CJ 12 STF'));
      await screen.findByRole('heading', { name: 'Fișa mașinii' });
      timers.pass();
      (await nextRequest('POST', TOLD)).flush(null);
    });

    it('says so on another page when it could not be noted', async () => {
      const user = await openAndNote();
      await user.click(screen.getByText('CJ 12 STF'));
      await screen.findByRole('heading', { name: 'Fișa mașinii' });
      timers.pass();
      loseConnection(await nextRequest('POST', TOLD));

      await waitFor(() => {
        expect(document.querySelector('ion-toast')?.message).toBe(
          'Nu s-a notat că ai vorbit despre CJ 12 STF. Nu ajungem la server. Verifică internetul și încearcă din nou.',
        );
      });
    });

    it('keeps the car and says why when it could not be noted, and tries again', async () => {
      const user = await openAndNote();
      timers.pass();
      refuse(await nextRequest('POST', TOLD), 500, 'INTERNAL_ERROR');

      expect(textOf(await screen.findByRole('alert'))).toMatch(
        /^Nu s-a notat că ai vorbit despre CJ 12 STF\. Ceva nu a mers\./,
      );
      await user.click(screen.getByRole('button', { name: TALKED }));
      await waitFor(() => {
        expect(screen.queryByRole('alert')).toBeNull();
      });
      timers.pass();
      await nextRequest('POST', TOLD);
    });

    it('says when to try again after too many calls', async () => {
      await openAndNote();
      timers.pass();
      refuse(await nextRequest('POST', TOLD), 429, 'RATE_LIMITED', {
        headers: { 'Retry-After': '9000' },
      });

      expect(textOf(await screen.findByRole('alert'))).toBe(
        'Nu s-a notat că ai vorbit despre CJ 12 STF. Prea multe cereri într-un timp scurt. Încearcă din nou peste 3 ore.',
      );
      expect(screen.getByRole('button', { name: TALKED })).toBeTruthy();
    });

    it('sends it at once when the page is about to go, in a way that outlasts it', async () => {
      const network = fakeFetch();
      await openAndNote();
      hide();

      const call: FetchCall = await network.next('POST', TOLD);
      expect(call.init.keepalive).toBe(true);
      expect(call.headers.get('Authorization')).toBe('Bearer token-1');
      call.answer(204);
      (await nextRequest('GET', REMINDERS)).flush(pageOf([]));
      timers.pass();
      window.dispatchEvent(new Event('pagehide'));
      expect(network.all).toHaveLength(1);
      expectNothingSent();
    });

    it('goes the usual way if the page is still here and the session was too old', async () => {
      const network = fakeFetch();
      await openAndNote();
      hide();
      (await network.next('POST', TOLD)).answer(401);

      refuse(await nextRequest('POST', TOLD), 401, 'UNAUTHENTICATED');
      (await nextRequest('POST', '/api/v1/auth/refresh')).flush(
        sessionOf(currentUser('MECHANIC'), 'token-2'),
      );
      const again = await nextRequest('POST', TOLD);
      expect(again.request.headers.get('Authorization')).toBe('Bearer token-2');
    });

    it('sends nothing for whoever comes after the person who has noted it', async () => {
      await openAndNote();
      new BroadcastChannel('carservice.session').postMessage(closedElsewhere('signed-out'));
      await screen.findByRole('heading', { name: 'Intră în cont' });

      timers.pass();
      expectNothingSent();
    });

    it('is not sent again by whoever comes after that person', async () => {
      const network = fakeFetch();
      await openAndNote();
      hide();
      const call = await network.next('POST', TOLD);
      new BroadcastChannel('carservice.session').postMessage(closedElsewhere('signed-out'));
      await screen.findByRole('heading', { name: 'Intră în cont' });

      call.answer(401);
      await drawn();
      expectNothingSent();
    });

    it('is sent before somebody signs out', async () => {
      const user = await openAndNote();
      await user.click(screen.getByRole('link', { name: /Ioana Șerban/ }));
      await user.click(await screen.findByRole('button', { name: 'Ieși din cont' }));

      const call = await nextRequest('POST', TOLD);
      TestBed.inject(HttpTestingController).expectNone('/api/v1/auth/logout');
      call.flush(null);
      await nextRequest('POST', '/api/v1/auth/logout');
    });
  });
});
