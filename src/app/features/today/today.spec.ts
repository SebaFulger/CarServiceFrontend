import { HttpTestingController } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { eventually } from '../../../testing/eventually';
import { CHANGE, FakeOutbox, NEW_JOB, WAITING_PHOTO } from '../../../testing/fake-outbox';
import { holdMinutes } from '../../../testing/hold-minutes';
import { holdTimers } from '../../../testing/hold-timers';
import { usePhone } from '../../../testing/media';
import { address, drawn, openApp, textOf } from '../../../testing/open-app';
import {
  APPOINTMENT,
  calendarOf,
  DUE,
  NO_VEHICLES,
  pageOf,
  RECORD,
  SETTINGS,
  TODAY,
  VEHICLE,
} from '../../../testing/records';
import {
  ApiShopSettings,
  Appointment,
  Calendar,
  DueVehicle,
  Role,
  ServiceRecordPage,
  Today,
  VehiclePage,
} from '../../core/api/models';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { OUTBOX } from '../../core/device/outbox';

const CALENDAR = '/api/v1/appointments';
const RECORDS = '/api/v1/service-records';
const NUMBERS = '/api/v1/today';
const ME = { id: 'user-ioana', fullName: 'Ioana Șerban' };
const OF_MECHANIC: Today = { ...TODAY, thisMonth: undefined, lastMonth: undefined };

function at(startTime: string, endTime: string, rest: Partial<Appointment> = {}): Appointment {
  return {
    ...APPOINTMENT,
    id: `at-${startTime.slice(0, 2)}`,
    startTime,
    endTime,
    mechanic: ME,
    ...rest,
  };
}

function job(serviceDate: string, rest: Partial<ServiceRecordPage['items'][number]> = {}) {
  return {
    ...RECORD,
    id: `job-${serviceDate}`,
    status: 'IN_PROGRESS' as const,
    serviceDate,
    ...rest,
  };
}

interface Morning {
  readonly as?: Role;
  readonly calendar?: Calendar;
  readonly started?: ServiceRecordPage;
  readonly drafts?: ServiceRecordPage;
  readonly toCall?: readonly DueVehicle[];
  readonly numbers?: Today;
  /** Asked for only when nobody comes. */
  readonly settings?: ApiShopSettings;
  /** Asked for only when there is nothing at all to do. */
  readonly vehicles?: VehiclePage;
}

describe('the page of the day', () => {
  beforeEach(() => {
    // Tuesday, ten to eight in Romania.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-12T05:50:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** The two lists of open jobs differ only in their query. */
  async function answerJobs(started: ServiceRecordPage, drafts: ServiceRecordPage) {
    const http = TestBed.inject(HttpTestingController);
    const queries = await eventually(() => {
      const requests = http.match(({ url }) => url === RECORDS);
      expect(requests).toHaveLength(2);
      return requests.map((request) => {
        const query = queryOf(request);
        request.flush(query['status'] === 'DRAFT' ? drafts : started);
        return query;
      });
    });
    return queries;
  }

  async function open({
    as = 'MECHANIC',
    calendar = calendarOf([]),
    started = pageOf([]),
    drafts = pageOf([]),
    toCall = [],
    numbers = as === 'MECHANIC' ? OF_MECHANIC : TODAY,
    settings,
    vehicles,
  }: Morning = {}): Promise<UserEvent> {
    const user = await openApp('/today', { as });
    const days = await nextRequest('GET', CALENDAR);
    expect(queryOf(days)).toEqual({ from: '2027-01-12', to: '2027-01-12' });
    days.flush(calendar);
    await answerJobs(started, drafts);
    (await nextRequest('GET', NUMBERS)).flush(numbers);
    if (as !== 'MECHANIC') {
      const calls = await nextRequest('GET', '/api/v1/reminders');
      expect(queryOf(calls)).toEqual({ told: 'false', size: '3' });
      calls.flush(pageOf(toCall, { totalItems: toCall.length && 41 }));
    }
    if (settings) {
      (await nextRequest('GET', '/api/v1/shop/settings')).flush(settings);
    }
    if (vehicles) {
      (await nextRequest('GET', '/api/v1/vehicles')).flush(vehicles);
    }
    await drawn();
    return user;
  }

  function section(name: string): HTMLElement {
    const heading = screen.getByRole('heading', { level: 2, name });
    return heading.closest('section') ?? document.head;
  }

  /** The time of each appointment, from the top. */
  function times(place: HTMLElement): string[] {
    return [...place.querySelectorAll('app-appointment-row .when')].map(textOf);
  }

  describe('of a mechanic', () => {
    it('has the day as its heading, and what comes first as its first line', async () => {
      await open({
        calendar: calendarOf([
          at('08:00', '09:00'),
          at('09:00', '10:00', { mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' } }),
          at('10:00', '11:00', { status: 'REQUESTED' }),
          at('11:00', '12:00', { status: 'CANCELLED' }),
          at('12:00', '13:00', { status: 'NO_SHOW' }),
        ]),
      });

      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Marți, 12 ianuarie');
      expect(document.title).toBe('Azi · CarService');
      expect(times(section('Programările mele'))).toEqual(['08:00–09:00', '10:00–11:00']);
      expect(screen.getByText('Cerută')).toBeTruthy();
    });

    it.each<[string, readonly Appointment[], string]>([
      ['the next one', [at('08:00', '09:00'), at('10:00', '11:00')], 'at-08'],
      [
        'not one that nobody has promised',
        [at('08:00', '09:00', { status: 'REQUESTED' }), at('10:00', '11:00')],
        'at-10',
      ],
      [
        'not one that has its job',
        [at('08:00', '09:00', { serviceRecordId: 'record-oil' }), at('10:00', '11:00')],
        'at-10',
      ],
      ['not one whose time is over', [at('07:00', '07:30'), at('10:00', '11:00')], 'at-10'],
      [
        'the car that is here already',
        [at('07:00', '07:30', { status: 'IN_SHOP' }), at('10:00', '11:00')],
        'at-07',
      ],
      [
        'the first one that was missed, when all are over',
        [at('06:00', '06:30'), at('07:00', '07:30')],
        'at-06',
      ],
    ])('begins the job of %s', async (_which, appointments, id) => {
      await open({ calendar: calendarOf(appointments) });

      expect(
        screen
          .getAllByRole('link', { name: 'Începe lucrarea' })
          .map((link) => link.getAttribute('href')),
      ).toEqual([`/vehicles/vehicle-logan/service-records/new?appointmentId=${id}`]);
    });

    it('begins a job without a car in the form that asks for it', async () => {
      await open({ calendar: calendarOf([at('08:00', '09:00', { vehicle: undefined })]) });

      expect(screen.getByRole('link', { name: 'Începe lucrarea' }).getAttribute('href')).toBe(
        '/service-records/new?appointmentId=at-08',
      );
    });

    it('puts what is done out of the way', async () => {
      await open({
        calendar: calendarOf([at('08:00', '09:00', { status: 'DONE' }), at('10:00', '11:00')]),
      });

      const done = screen.getByText('1 programare gata').closest('details');
      expect(done?.open).toBe(false);
      expect(times(done ?? document.head)).toEqual(['08:00–09:00']);
    });

    it('takes on what nobody has, with all that is known about it', async () => {
      const nobodys = at('15:00', '16:00', { mechanic: undefined });
      const user = await open({ calendar: calendarOf([nobodys]) });
      await user.click(screen.getByRole('button', { name: 'O iau eu, ora 15:00' }));

      const change = await nextRequest('PUT', `${CALENDAR}/at-15`);
      expect(bodyOf(change)).toEqual({
        day: '2027-01-12',
        startTime: '15:00',
        endTime: '16:00',
        status: 'CONFIRMED',
        mechanicId: 'user-ioana',
        vehicleId: 'vehicle-logan',
        notes: 'Zgomot la frână',
        version: 3,
      });
      change.flush({ ...nobodys, mechanic: ME });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([{ ...nobodys, mechanic: ME }]));

      expect(await screen.findByRole('link', { name: 'Începe lucrarea' })).toBeTruthy();
      expect(screen.queryByRole('heading', { name: 'Fără mecanic' })).toBeNull();
    });

    it.each<[string, Partial<Appointment>]>([
      ['is done', { status: 'DONE' }],
      ['a colleague has begun', { status: 'IN_SHOP', serviceRecordId: 'record-oil' }],
    ])('does not offer to take on what %s', async (_what, rest) => {
      await open({
        calendar: calendarOf([at('08:00', '09:00', { mechanic: undefined, ...rest })]),
      });

      expect(screen.queryByRole('button', { name: /^O iau eu/ })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Fără mecanic' })).toBeNull();
    });

    it('says why it could not be taken on', async () => {
      const user = await open({
        calendar: calendarOf([at('15:00', '16:00', { mechanic: undefined })]),
      });
      await user.click(screen.getByRole('button', { name: 'O iau eu, ora 15:00' }));
      refuse(await nextRequest('PUT', `${CALENDAR}/at-15`), 409, 'MECHANIC_BUSY');

      expect(await screen.findByText(/^Ai deja altceva la ora asta\./)).toBeTruthy();
    });

    it('shows the five oldest of the own open jobs, and leads to the rest', async () => {
      await openApp('/today', { as: 'MECHANIC' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([at('08:00', '09:00')]));
      const queries = await answerJobs(
        pageOf(
          [
            job('2026-12-29'),
            job('2027-01-04'),
            job('2027-01-05'),
            job('2027-01-06'),
            job('2027-01-07'),
          ],
          { totalItems: 7 },
        ),
        pageOf([job('2026-11-18', { status: 'DRAFT' }), job('2027-01-08', { status: 'DRAFT' })]),
      );

      const common = {
        mechanicId: 'user-ioana',
        sort: 'SERVICE_DATE',
        direction: 'ASC',
        size: '5',
      };
      expect(queries).toEqual([
        { ...common, status: 'IN_PROGRESS' },
        { ...common, status: 'DRAFT' },
      ]);
      await screen.findByRole('heading', { name: 'Lucrările mele deschise' });
      const work = section('Lucrările mele deschise');
      expect(within(work).getAllByRole('listitem').map(textOf)).toEqual([
        expect.stringMatching(/^CJ 12 STF ?Schimb ulei și filtre ?18 nov\. 2026 ?Ciornă$/),
        expect.stringMatching(/29 dec\. 2026$/),
        expect.stringMatching(/4 ian\. 2027$/),
        expect.stringMatching(/5 ian\. 2027$/),
        expect.stringMatching(/6 ian\. 2027$/),
      ]);
      const list = '/service-records?sort=SERVICE_DATE&direction=ASC&mechanicId=user-ioana&status=';
      expect(within(work).getByRole('link', { name: '7 în lucru' }).getAttribute('href')).toBe(
        `${list}IN_PROGRESS`,
      );
      expect(within(work).getByRole('link', { name: '2 ciorne' }).getAttribute('href')).toBe(
        `${list}DRAFT`,
      );
    });

    it('has the number of cars to call about, and no money', async () => {
      await open({ calendar: calendarOf([at('08:00', '09:00')]) });

      const calls = screen.getByRole('link', { name: '7 mașini de sunat' });
      expect(calls.getAttribute('href')).toBe('/due');
      expect(document.body.textContent).not.toMatch(/lei|Luna aceasta/);
      TestBed.inject(HttpTestingController).expectNone(({ url }) => url === '/api/v1/reminders');
    });

    it('says that someone has the day off, or that the shop is closed', async () => {
      const day = { fromDay: '2027-01-12', toDay: '2027-01-14' };
      await open({
        calendar: calendarOf([], { timeOff: [{ ...day, id: 'off-1', mechanic: ME }] }),
        settings: SETTINGS,
        started: pageOf([job('2027-01-04')]),
      });

      expect(screen.getByText('Ai liber azi.')).toBeTruthy();
      expect(screen.queryByText('Nicio programare azi.')).toBeNull();
    });

    it('does not take the day off of a colleague for their own', async () => {
      const mechanic = { id: 'user-vlad', fullName: 'Vlad Stănescu' };
      await open({
        calendar: calendarOf([], {
          timeOff: [{ id: 'off-1', mechanic, fromDay: '2027-01-12', toDay: '2027-01-12' }],
        }),
        settings: SETTINGS,
        started: pageOf([job('2027-01-04')]),
      });

      expect(screen.getByText('Nicio programare azi.')).toBeTruthy();
    });
  });

  describe('of an owner', () => {
    it('has everyone by time, with whoever looks after the car', async () => {
      await open({
        as: 'OWNER',
        calendar: calendarOf([
          at('08:00', '09:00', { mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' } }),
          at('09:00', '10:00', { mechanic: undefined }),
          at('10:00', '11:00'),
        ]),
      });

      const rows = [...section('Programările de azi').querySelectorAll('app-appointment-row')].map(
        textOf,
      );
      expect(rows).toEqual([
        expect.stringMatching(/^08:00.*Vlad Stănescu/),
        expect.stringMatching(/^09:00.*Fără mecanic/),
        expect.stringMatching(/^10:00.*Ioana Șerban/),
      ]);
      // Only what is their own.
      expect(screen.getByRole('link', { name: 'Începe lucrarea' }).getAttribute('href')).toMatch(
        /at-10$/,
      );
      expect(screen.queryByRole('button', { name: /^O iau eu/ })).toBeNull();
    });

    it('has the first cars to call about, with the phone', async () => {
      await open({ as: 'OWNER', calendar: calendarOf([at('08:00', '09:00')]), toCall: [DUE] });

      const calls = within(section('De sunat'));
      expect(calls.getByText('a expirat pe 5 ian. 2027')).toBeTruthy();
      expect(calls.getByRole('link', { name: '0744 118 203' })).toBeTruthy();
      expect(
        calls.getByRole('link', { name: 'Vezi toate: 41 de mașini' }).getAttribute('href'),
      ).toBe('/due');
    });

    it('notes a call, and then shows whom to call next', async () => {
      const timers = holdTimers(5000);
      const user = await open({
        as: 'OWNER',
        calendar: calendarOf([at('08:00', '09:00')]),
        toCall: [DUE],
      });
      await user.click(
        within(section('De sunat')).getByRole('button', {
          name: 'Am vorbit cu clientul, CJ 12 STF',
        }),
      );
      timers.pass();
      (await nextRequest('POST', '/api/v1/vehicles/vehicle-logan/told')).flush(null);

      (await nextRequest('GET', NUMBERS)).flush(TODAY);
      (await nextRequest('GET', '/api/v1/reminders')).flush(pageOf([]));
      expect(await screen.findByText('Nimeni de sunat.')).toBeTruthy();
    });

    it('says in one sentence each what was finished, and leads to the report', async () => {
      await open({ as: 'READ_ONLY', calendar: calendarOf([at('08:00', '09:00')]) });

      expect(
        screen.getByText('Luna aceasta: 34 de lucrări terminate, 28.450,00 lei.'),
      ).toBeTruthy();
      expect(
        screen.getByText('Până pe 12 luna trecută: 31 de lucrări terminate, 25.900,00 lei.'),
      ).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Vezi raportul' }).getAttribute('href')).toBe(
        '/reports',
      );
    });

    it('compares the 31st with the last day of a shorter month', async () => {
      vi.setSystemTime(new Date('2027-03-31T05:50:00Z'));
      await openApp('/today', { as: 'OWNER' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
      await answerJobs(pageOf([job('2027-01-04')]), pageOf([]));
      (await nextRequest('GET', '/api/v1/shop/settings')).flush(SETTINGS);
      (await nextRequest('GET', NUMBERS)).flush({ ...TODAY, day: '2027-03-31' });

      expect(await screen.findByText(/^Până pe 28 luna trecută:/)).toBeTruthy();
    });

    it('is told on a Sunday that the shop is closed', async () => {
      vi.setSystemTime(new Date('2027-01-17T05:50:00Z'));
      await openApp('/today', { as: 'OWNER' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
      await answerJobs(pageOf([job('2027-01-04')]), pageOf([]));
      (await nextRequest('GET', '/api/v1/shop/settings')).flush({ ...SETTINGS, version: 1 });

      expect(await screen.findByText('Service-ul e închis azi.')).toBeTruthy();
      expect(screen.queryByText('Nicio programare azi.')).toBeNull();
    });
  });

  describe('of a new shop', () => {
    const NOTHING: Morning = { settings: SETTINGS, vehicles: NO_VEHICLES };

    it('leads its owner to the first two steps, and shows nothing else', async () => {
      await open({ ...NOTHING, as: 'OWNER' });

      const steps = within(section('De aici începi')).getAllByRole('link');
      expect(steps.map((step) => [textOf(step), step.getAttribute('href')])).toEqual([
        ['Pune programul service-ului', '/shop/settings'],
        ['Adaugă prima mașină', '/vehicles/new'],
      ]);
      expect(document.body.textContent).not.toMatch(/Nicio programare|Luna aceasta|Nimeni/);
    });

    it('leaves out the step that has been done', async () => {
      await open({ ...NOTHING, as: 'OWNER', settings: { ...SETTINGS, version: 0 } });

      expect(within(section('De aici începi')).getAllByRole('link').map(textOf)).toEqual([
        'Adaugă prima mașină',
      ]);
    });

    it('does not ask a mechanic for the hours', async () => {
      await open(NOTHING);

      expect(within(section('De aici începi')).getAllByRole('link').map(textOf)).toEqual([
        'Adaugă prima mașină',
      ]);
    });

    it('still asks for the hours once there is a car', async () => {
      await open({ as: 'OWNER', settings: SETTINGS, vehicles: pageOf([VEHICLE]) });

      expect(screen.getByText('Nicio programare azi.')).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Pune programul service-ului' })).toBeTruthy();
    });

    it('has nothing to do for those who only read', async () => {
      await open({ as: 'READ_ONLY', settings: SETTINGS });

      expect(screen.getByText('Nicio programare azi.')).toBeTruthy();
      expect(screen.queryByRole('link', { name: 'Programează' })).toBeNull();
    });
  });

  it('offers an appointment on a free day', async () => {
    usePhone();
    await open({ settings: SETTINGS, vehicles: pageOf([VEHICLE]) });

    expect(screen.getByRole('link', { name: 'Programează' }).getAttribute('href')).toBe(
      '/appointments/new',
    );
  });

  describe('when something is missing', () => {
    it('is complete without the numbers, and does not repeat that there is no signal', async () => {
      await openApp('/today', { as: 'OWNER' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([at('08:00', '09:00')]));
      await answerJobs(pageOf([job('2027-01-04')]), pageOf([]));
      loseConnection(await nextRequest('GET', NUMBERS));
      loseConnection(await nextRequest('GET', '/api/v1/reminders'));
      await drawn();

      expect(screen.getAllByRole('heading').map(textOf)).toEqual([
        'Marți, 12 ianuarie',
        'Programările de azi',
        'Lucrări deschise',
      ]);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull();
    });

    it('offers a phone without a signal the work, and nothing that only the server can do', async () => {
      usePhone();
      const asOf = signal<number | undefined>(Date.now());
      TestBed.overrideProvider(OFFLINE_COPY, { useValue: { asOf } });
      await openApp('/today', { as: 'MECHANIC' });
      const kept = [at('08:00', '09:00'), at('15:00', '16:00', { mechanic: undefined })];
      (await nextRequest('GET', CALENDAR)).flush(calendarOf(kept, { complete: false }));
      await answerJobs(pageOf([]), pageOf([]));
      loseConnection(await nextRequest('GET', NUMBERS));

      expect(await screen.findByRole('link', { name: 'Începe lucrarea' })).toBeTruthy();
      expect(times(section('Programările mele'))).toEqual(['08:00–09:00', '15:00–16:00']);
      expect(screen.queryByRole('button', { name: /^O iau eu/ })).toBeNull();
      expect(screen.getByText(/Unele lipsesc\.$/)).toBeTruthy();

      asOf.set(undefined);
      (await nextRequest('GET', CALENDAR)).flush(calendarOf(kept));
      expect(await screen.findByRole('button', { name: /^O iau eu/ })).toBeTruthy();
    });

    it('does not keep a phone waiting for the hours of the shop, which it cannot know', async () => {
      usePhone();
      TestBed.overrideProvider(OFFLINE_COPY, { useValue: { asOf: signal(Date.now()) } });
      await openApp('/today', { as: 'MECHANIC' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
      await answerJobs(pageOf([job('2027-01-04')]), pageOf([]));
      // A weak signal can keep these for a long time.
      await nextRequest('GET', '/api/v1/shop/settings');
      await nextRequest('GET', NUMBERS);

      expect(await screen.findByText('Nicio programare azi.')).toBeTruthy();
      expect(section('Lucrările mele deschise')).toBeTruthy();
    });

    it('asks for as many jobs more as may be finished on the phone already', async () => {
      usePhone();
      const outbox = new FakeOutbox();
      const settled = () => {
        outbox.entries.set([CHANGE, NEW_JOB, WAITING_PHOTO]);
        return Promise.resolve();
      };
      Object.assign(outbox, { settled });
      TestBed.overrideProvider(OUTBOX, { useValue: outbox });
      await openApp('/today', { as: 'MECHANIC' });

      const queries = await answerJobs(pageOf([]), pageOf([]));
      expect(queries).toMatchObject([{ size: '6' }, { size: '6' }]);
    });

    it('can ask for the numbers again if the server did not have them', async () => {
      const user = await openApp('/today', { as: 'MECHANIC' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([at('08:00', '09:00')]));
      await answerJobs(pageOf([]), pageOf([]));
      refuse(await nextRequest('GET', NUMBERS), 500, 'INTERNAL_ERROR');
      await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
      (await nextRequest('GET', NUMBERS)).flush(OF_MECHANIC);

      expect(await screen.findByRole('link', { name: '7 mașini de sunat' })).toBeTruthy();
    });

    it('says once that nothing could be loaded, and tries all of it again', async () => {
      const user = await openApp('/today', { as: 'MECHANIC' });
      const http = TestBed.inject(HttpTestingController);
      loseConnection(await nextRequest('GET', CALENDAR));
      loseConnection(await nextRequest('GET', NUMBERS));
      loseConnection(
        await eventually(() => {
          const [first, second] = http.match(({ url }) => url === RECORDS);
          expect(second).toBeDefined();
          return first;
        }),
      );
      await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));

      (await nextRequest('GET', CALENDAR)).flush(calendarOf([at('08:00', '09:00')]));
      await answerJobs(pageOf([]), pageOf([]));
      await waitFor(() => {
        expect(times(section('Programările mele'))).toEqual(['08:00–09:00']);
      });
    });
  });

  it('follows the clock of the server, not that of the computer', async () => {
    vi.setSystemTime(new Date('2027-01-10T05:50:00Z'));
    await openApp('/today', { as: 'MECHANIC' });
    const wrongDay = await nextRequest('GET', CALENDAR);
    (await nextRequest('GET', NUMBERS)).flush(OF_MECHANIC);

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Marți, 12 ianuarie');
    });
    expect(queryOf(await nextRequest('GET', CALENDAR))).toEqual({
      from: '2027-01-12',
      to: '2027-01-12',
    });
    expect(wrongDay.cancelled).toBe(true);
  });

  it('is up to date for whoever comes back the next morning', async () => {
    await open({ settings: SETTINGS, started: pageOf([job('2027-01-04')]) });
    expect(screen.getByText('Nicio programare azi.')).toBeTruthy();
    vi.setSystemTime(new Date('2027-01-13T05:50:00Z'));

    document.dispatchEvent(new Event('visibilitychange'));

    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Miercuri, 13 ianuarie');
    });
    const calendar = await nextRequest('GET', CALENDAR);
    expect(queryOf(calendar)).toEqual({ from: '2027-01-13', to: '2027-01-13' });
    // Yesterday was empty, and nobody knows that of today yet.
    expect(screen.queryByText('Nicio programare azi.')).toBeNull();
  });

  it('goes on by itself while it lies open: who is next, and the new day', async () => {
    const minutes = holdMinutes();
    await open({ calendar: calendarOf([at('08:00', '09:00'), at('10:00', '11:00')]) });
    const next = () =>
      textOf(screen.getByRole('link', { name: 'Începe lucrarea' }).closest('li') ?? document.head);
    expect(next()).toMatch(/^08:00/);

    vi.setSystemTime(new Date('2027-01-12T07:01:00Z'));
    minutes.pass();
    await waitFor(() => {
      expect(next()).toMatch(/^10:00/);
    });
    TestBed.inject(HttpTestingController).verify();

    vi.setSystemTime(new Date('2027-01-12T22:00:30Z'));
    minutes.pass();
    expect(queryOf(await nextRequest('GET', CALENDAR))).toEqual({
      from: '2027-01-13',
      to: '2027-01-13',
    });
    (await nextRequest('GET', NUMBERS)).flush({ ...OF_MECHANIC, day: '2027-01-13' });
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Miercuri, 13 ianuarie');
  });

  it('is where someone returns to from an appointment', async () => {
    const user = await open({ calendar: calendarOf([at('08:00', '09:00')]) });
    await user.click(screen.getByRole('link', { name: /^08:00/ }));
    (await nextRequest('GET', `${CALENDAR}/at-08`)).flush(at('08:00', '09:00'));
    await user.click(await screen.findByRole('link', { name: 'Înapoi la Azi' }));

    await waitFor(() => {
      expect(address()).toBe('/today');
    });
  });
});
