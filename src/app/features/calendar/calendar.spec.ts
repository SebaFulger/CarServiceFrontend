import { HttpTestingController } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { holdMinutes } from '../../../testing/hold-minutes';
import { usePhone } from '../../../testing/media';
import { address, drawn, openApp, textOf } from '../../../testing/open-app';
import { APPOINTMENT, calendarOf, SETTINGS } from '../../../testing/records';
import { ApiShopSettings, Appointment, Calendar, Role, TimeOff } from '../../core/api/models';
import { OFFLINE_COPY } from '../../core/device/offline-copy';

const CALENDAR = '/api/v1/appointments';
const HOURS = '/api/v1/shop/settings';
const VLAD = { id: 'user-vlad', fullName: 'Vlad Stănescu' };
const IOANA = { id: 'user-ioana', fullName: 'Ioana Șerban' };

function at(startTime: string, endTime: string, rest: Partial<Appointment> = {}): Appointment {
  return { ...APPOINTMENT, id: `at-${startTime}`, startTime, endTime, ...rest };
}

const VLAD_OFF: TimeOff = {
  id: 'off-1',
  mechanic: VLAD,
  fromDay: '2027-01-12',
  toDay: '2027-01-14',
  notes: 'Concediu',
};

describe('the calendar', () => {
  beforeEach(() => {
    // Tuesday, a quarter past ten in Romania.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-12T08:15:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  interface Visit {
    readonly as?: Role;
    readonly page?: string;
    readonly settings?: ApiShopSettings;
  }

  /** Opens the calendar and returns what it has asked for. */
  async function open(
    calendar: Calendar,
    { as = 'MECHANIC', page = '/calendar', settings = SETTINGS }: Visit = {},
  ): Promise<{ user: UserEvent; query: Record<string, string | null> }> {
    const user = await openApp(page, { as });
    const request = await nextRequest('GET', CALENDAR);
    request.flush(calendar);
    (await nextRequest('GET', HOURS)).flush(settings);
    await drawn();
    return { user, query: queryOf(request) };
  }

  const title = () => textOf(screen.getAllByRole('heading', { level: 2 })[0]);
  /** Each entry as it is read out, one after the other. */
  const list = () => within(main()).getAllByRole('listitem').map(textOf);
  const main = () => screen.getByRole('main');

  describe('by day, on a desktop', () => {
    it('is one list by time across all mechanics, with everything that a screen reader needs', async () => {
      const { query } = await open(
        calendarOf([
          at('08:00', '09:00', { mechanic: IOANA, status: 'DONE' }),
          at('09:00', '10:00', { status: 'REQUESTED', vehicle: undefined, contactName: 'Radu' }),
          at('10:00', '11:00', { mechanic: undefined, notes: undefined }),
          at('11:00', '12:00'),
        ]),
      );

      expect(query).toEqual({ from: '2027-01-12', to: '2027-01-12' });
      expect(title()).toBe('Azi, marți, 12 ianuarie 2027');
      expect(list()).toEqual([
        '08:00–09:00 Gata CJ 12 STF Ioana Șerban Zgomot la frână',
        '09:00–10:00 Cerută Radu Vlad Stănescu Zgomot la frână',
        '10:00–11:00 Confirmată CJ 12 STF Fără mecanic',
        '11:00–12:00 Confirmată CJ 12 STF Vlad Stănescu Zgomot la frână',
      ]);
      expect(
        within(main())
          .getByRole('link', { name: /^11:00/ })
          .getAttribute('href'),
      ).toBe('/appointments/at-11:00');
    });

    it('books an empty time with a click, for the mechanic of that column', async () => {
      const { user } = await open(calendarOf([]));
      const [, ofVlad] = screen.getAllByText('10:30', { selector: 'a' });
      await user.click(ofVlad);

      await waitFor(() => {
        expect(address()).toBe(
          '/appointments/new?day=2027-01-12&startTime=10:30&mechanicId=user-vlad',
        );
      });
    });

    it('offers no empty time on a day that has passed, or of someone who is off', async () => {
      await open(calendarOf([], { timeOff: [VLAD_OFF] }));
      expect(screen.getAllByText('10:30', { selector: 'a' })).toHaveLength(1);

      await reopen('/calendar?day=2027-01-11', 'MECHANIC');
      expect(screen.queryByText('10:30', { selector: 'a' })).toBeNull();
    });

    it('lets others only look', async () => {
      await open(calendarOf([at('10:00', '11:00')]), { as: 'READ_ONLY' });

      expect(screen.queryByRole('link', { name: 'Programează' })).toBeNull();
      expect(screen.queryByText('10:30', { selector: 'a' })).toBeNull();
      expect(list()).toHaveLength(1);
    });

    it('says who is off, and lets an owner take that back', async () => {
      const { user } = await open(calendarOf([], { timeOff: [VLAD_OFF] }), { as: 'OWNER' });
      expect(list()[0]).toMatch(/^Vlad Stănescu:\s?Liber/);
      expect(list()[0]).toContain('Concediu');

      await user.click(screen.getByRole('button', { name: /^Șterge zilele libere/ }));
      const question = await screen.findByRole('alertdialog', { name: 'Ștergi zilele libere?' });
      expect(textOf(question)).toContain('Vlad Stănescu, 12–14 ianuarie 2027.');
      await user.click(within(question).getByRole('button', { name: 'Șterge zilele libere' }));
      (await nextRequest('DELETE', '/api/v1/time-off/off-1')).flush(null);
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));

      await waitFor(() => {
        expect(within(main()).queryAllByRole('listitem')).toEqual([]);
        expect(document.querySelector('ion-toast')?.message).toBe('Zilele libere au fost șterse.');
      });
    });

    it('keeps what was cancelled apart from what comes', async () => {
      await open(
        calendarOf([
          at('10:00', '11:00', { status: 'CANCELLED' }),
          at('11:00', '12:00', { status: 'NO_SHOW' }),
        ]),
      );

      expect(screen.getByRole('heading', { name: 'Anulate sau neprezentate' })).toBeTruthy();
      expect(list()).toEqual([
        '10:00–11:00 CJ 12 STF Dacia Logan MCV Vlad Stănescu Anulată Zgomot la frână',
        '11:00–12:00 CJ 12 STF Dacia Logan MCV Vlad Stănescu Nu a venit Zgomot la frână',
      ]);
      expect(screen.getAllByRole('status').map(textOf)).toContain(
        'Azi, marți, 12 ianuarie 2027. Nicio programare în ziua aceasta.',
      );
    });

    it('says that the shop is closed on a Sunday, and still shows who comes', async () => {
      await open(calendarOf([]), { page: '/calendar?day=2027-01-17' });
      expect(screen.getByText('Service-ul e închis în ziua aceasta.')).toBeTruthy();
      expect(screen.queryByRole('region')).toBeNull();

      await reopen(
        '/calendar?day=2027-01-24',
        'MECHANIC',
        calendarOf([at('10:00', '11:00', { day: '2027-01-24' })]),
      );
      expect(screen.getByText('Service-ul e închis în ziua aceasta.')).toBeTruthy();
      expect(list()).toHaveLength(1);
    });

    it('shows the usual hours if those of the shop could not be loaded', async () => {
      await openApp('/calendar', { as: 'MECHANIC' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
      loseConnection(await nextRequest('GET', HOURS));

      expect(await screen.findAllByText('16:30', { selector: 'a' })).toHaveLength(2);
      expect(screen.queryByText('17:00', { selector: 'a' })).toBeNull();
      expect(screen.queryByText('Service-ul e închis în ziua aceasta.')).toBeNull();
    });
  });

  describe('moves through the days', () => {
    it('with its buttons and with the arrow keys, and back to today', async () => {
      const { user } = await open(calendarOf([]));
      expect(screen.queryByRole('button', { name: 'Azi' })).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Ziua următoare' }));
      const next = await nextRequest('GET', CALENDAR);
      expect(queryOf(next)).toEqual({ from: '2027-01-13', to: '2027-01-13' });
      next.flush(calendarOf([]));
      await waitFor(() => {
        expect(title()).toBe('miercuri, 13 ianuarie 2027');
        expect(address()).toBe('/calendar?day=2027-01-13');
      });

      await user.keyboard('{ArrowLeft}');
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
      await waitFor(() => {
        expect(address()).toBe('/calendar');
      });
      await user.keyboard('{ArrowLeft}');
      expect(queryOf(await nextRequest('GET', CALENDAR))['from']).toBe('2027-01-11');

      await user.click(await screen.findByRole('button', { name: 'Azi' }));
      expect(queryOf(await nextRequest('GET', CALENDAR))['from']).toBe('2027-01-12');
    });

    it('but not with the arrow keys of the choice between day, week and month', async () => {
      const { user } = await open(calendarOf([]));
      screen.getByRole('radio', { name: 'Zi' }).focus();
      await user.keyboard('{ArrowRight}');
      await drawn();

      expect(address()).not.toContain('day=');
    });

    it('never shows the appointments of one day under another', async () => {
      const { user } = await open(calendarOf([at('10:00', '11:00')]));
      await user.click(screen.getByRole('button', { name: 'Ziua următoare' }));
      await nextRequest('GET', CALENDAR);

      expect(within(main()).queryAllByRole('listitem')).toEqual([]);
    });

    it('starts with today if the address has no real day', async () => {
      const { query } = await open(calendarOf([]), { page: '/calendar?day=2027-02-30&view=an' });

      expect(query['from']).toBe('2027-01-12');
    });
  });

  it('is loaded again when the page comes back to the front, also on another day', async () => {
    await open(calendarOf([]));
    vi.setSystemTime(new Date('2027-01-12T22:30:00Z'));
    fireEvent(document, new Event('visibilitychange'));

    // Half past midnight in Romania, and still the day before in UTC.
    const again = await nextRequest('GET', CALENDAR);
    expect(queryOf(again)['from']).toBe('2027-01-13');
    again.flush(calendarOf([at('10:00', '11:00', { day: '2027-01-13' })]));
    await waitFor(() => {
      expect(title()).toBe('Azi, miercuri, 13 ianuarie 2027');
      expect(list()).toHaveLength(1);
    });
  });

  describe('after midnight, while it lies open', () => {
    const MIDNIGHT = new Date('2027-01-12T22:00:30Z');

    it.each([
      {
        view: 'day',
        before: '2027-01-12T21:59:30Z',
        after: '2027-01-12T22:00:30Z',
        days: { from: '2027-01-13', to: '2027-01-13' },
        heading: 'Azi, miercuri, 13 ianuarie 2027',
      },
      {
        view: 'month',
        before: '2027-01-31T21:59:30Z',
        after: '2027-01-31T22:00:30Z',
        days: { from: '2027-02-01', to: '2027-02-28' },
        heading: 'februarie 2027',
      },
    ])('goes on to the $view that has begun', async ({ view, before, after, days, heading }) => {
      const minutes = holdMinutes();
      vi.setSystemTime(new Date(before));
      await open(calendarOf([at('10:00', '11:00')]), { page: `/calendar?view=${view}` });
      minutes.pass();
      TestBed.inject(HttpTestingController).verify();

      vi.setSystemTime(new Date(after));
      minutes.pass();
      const next = await nextRequest('GET', CALENDAR);
      expect(queryOf(next)).toEqual(days);
      // What was there would pass for the new one.
      expect(within(main()).queryAllByRole('listitem')).toEqual([]);
      next.flush(calendarOf([]));
      await waitFor(() => {
        expect(title()).toBe(heading);
      });
      expect(address()).not.toContain('day=');
    });

    it('stays on a day that somebody has chosen, and only says that it is today', async () => {
      const minutes = holdMinutes();
      await open(calendarOf([at('10:00', '11:00', { day: '2027-01-13' })]), {
        page: '/calendar?day=2027-01-13',
      });
      expect(title()).toBe('miercuri, 13 ianuarie 2027');

      vi.setSystemTime(MIDNIGHT);
      minutes.pass();
      await waitFor(() => {
        expect(title()).toBe('Azi, miercuri, 13 ianuarie 2027');
      });
      vi.setSystemTime(new Date('2027-01-13T22:00:30Z'));
      minutes.pass();
      await waitFor(() => {
        expect(title()).toBe('miercuri, 13 ianuarie 2027');
      });
      expect(list()).toHaveLength(1);
      TestBed.inject(HttpTestingController).verify();
    });

    it('keeps what somebody is typing in the search, and whose day they look at', async () => {
      const minutes = holdMinutes();
      const page = '/calendar?mechanicId=user-vlad';
      const { user } = await open(calendarOf([at('10:00', '11:00')]), { page });
      const search = screen.getByRole<HTMLInputElement>('combobox', { name: 'Caută orice' });
      await user.type(search, 'u');

      vi.setSystemTime(MIDNIGHT);
      minutes.pass();
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
      await drawn();
      expect([search.value, search.isConnected, document.activeElement]).toEqual([
        'u',
        true,
        search,
      ]);
      expect(address()).toBe(page);
    });
  });

  it('keeps what it shows while the same day is loaded again', async () => {
    await open(calendarOf([at('10:00', '11:00')]));
    fireEvent(document, new Event('visibilitychange'));
    await nextRequest('GET', CALENDAR);

    expect(list()).toHaveLength(1);
  });

  it('offers to try again when it could not be loaded', async () => {
    const user = await openApp('/calendar', { as: 'MECHANIC' });
    loseConnection(await nextRequest('GET', CALENDAR));
    (await nextRequest('GET', HOURS)).flush(SETTINGS);
    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', CALENDAR)).flush(calendarOf([at('10:00', '11:00')]));

    await waitFor(() => {
      expect(list()).toHaveLength(1);
    });
  });

  it('says when some are missing', async () => {
    await open(calendarOf([], { complete: false }));

    expect(screen.getByText(/^Sunt prea multe programări/)).toBeTruthy();
  });

  describe('by week', () => {
    it('has a line for each appointment under its day, with time, plate and state', async () => {
      const { query } = await open(
        calendarOf(
          [
            at('10:00', '11:00', { day: '2027-01-12' }),
            at('08:00', '09:00', { day: '2027-01-14', status: 'REQUESTED' }),
            at('09:00', '10:00', { day: '2027-01-14', status: 'CANCELLED' }),
          ],
          { timeOff: [VLAD_OFF, { id: 'off-2', fromDay: '2027-01-15', toDay: '2027-01-15' }] },
        ),
        { page: '/calendar?view=week' },
      );

      expect(query).toEqual({ from: '2027-01-11', to: '2027-01-17' });
      expect(title()).toBe('11–17 ianuarie 2027');
      const days = screen
        .getAllByRole('heading', { level: 3 })
        .map((day) => [...(day.parentElement?.children ?? [])].map(textOf).join(' '));
      expect(days).toEqual([
        'lun., 11 ian. Nimic',
        'mar., 12 ian. Vlad Stănescu: Liber 10:00 CJ 12 STF Confirmată',
        'mie., 13 ian. Vlad Stănescu: Liber Nimic',
        'joi, 14 ian. Vlad Stănescu: Liber 08:00 CJ 12 STF Cerută',
        'vin., 15 ian. Închis',
        'sâm., 16 ian. Închis',
        'dum., 17 ian. Închis',
      ]);
    });

    it('opens a day', async () => {
      const { user } = await open(calendarOf([]), { page: '/calendar?view=week' });
      await user.click(screen.getByRole('link', { name: 'joi, 14 ian.' }));

      await waitFor(() => {
        expect(address()).toBe('/calendar?day=2027-01-14');
      });
      expect(queryOf(await nextRequest('GET', CALENDAR))).toEqual({
        from: '2027-01-14',
        to: '2027-01-14',
      });
    });
  });

  describe('by month', () => {
    it('counts the appointments of each day, and names nobody', async () => {
      const { query } = await open(
        calendarOf([
          at('10:00', '11:00'),
          at('11:00', '12:00'),
          at('12:00', '13:00', { status: 'NO_SHOW' }),
          at('10:00', '11:00', { day: '2027-01-31' }),
        ]),
        { page: '/calendar?view=month' },
      );

      expect(query).toEqual({ from: '2026-12-28', to: '2027-01-31' });
      expect(title()).toBe('ianuarie 2027');
      const table = screen.getByRole('table', { name: 'ianuarie 2027' });
      expect(within(table).getAllByRole('row')).toHaveLength(6);
      expect(
        within(table).getByRole('link', { name: 'marți, 12 ianuarie 2027 2 programări' }),
      ).toBeTruthy();
      expect(
        within(table).getByRole('link', {
          name: /^duminică, 31 ianuarie 2027 1 programare\s+Închis$/,
        }),
      ).toBeTruthy();
      expect(textOf(table)).not.toContain('CJ');
      expect(textOf(table)).not.toContain('Vlad');
    });

    it('goes from the last day of a month to the last one of a shorter month', async () => {
      const { user } = await open(calendarOf([]), {
        page: '/calendar?view=month&day=2027-01-31',
      });
      await user.click(screen.getByRole('button', { name: 'Luna următoare' }));

      expect(queryOf(await nextRequest('GET', CALENDAR))).toEqual({
        from: '2027-02-01',
        to: '2027-02-28',
      });
    });
  });

  describe('on a phone', () => {
    beforeEach(usePhone);

    it('shows one mechanic at a time, oneself first, with the room that is left', async () => {
      const { user } = await open(
        calendarOf([
          at('09:00', '10:00', { mechanic: IOANA, notes: undefined }),
          at('12:00', '13:00', { mechanic: IOANA, notes: undefined }),
          at('12:00', '13:00', { id: 'asked', mechanic: IOANA, status: 'REQUESTED' }),
          at('14:00', '15:00'),
          at('15:00', '16:00', { mechanic: undefined }),
        ]),
      );

      const who = screen.getByLabelText<HTMLSelectElement>('Mecanic');
      expect([...who.options].map(textOf)).toEqual([
        'Ioana Șerban: 3 programări',
        'Fără mecanic: 1 programare',
        'Vlad Stănescu: 1 programare',
      ]);
      expect(who.value).toBe('user-ioana');
      // It is a quarter past ten, so what was free before is of no use to anybody.
      expect(list()).toEqual([
        '09:00–10:00 CJ 12 STF Dacia Logan MCV Confirmată',
        '10:15–12:00 Loc liber',
        '12:00–13:00 CJ 12 STF Dacia Logan MCV Confirmată',
        '12:00–13:00 CJ 12 STF Dacia Logan MCV Cerută Zgomot la frână',
        '13:00–17:00 Loc liber',
      ]);
      expect(screen.getByRole('link', { name: '13:00–17:00 Loc liber' }).getAttribute('href')).toBe(
        '/appointments/new?day=2027-01-12&startTime=13:00&mechanicId=user-ioana',
      );

      await user.click(screen.getByRole('button', { name: 'Fără mecanic: 1 programare' }));
      await waitFor(() => {
        expect(list()).toEqual([
          '15:00–16:00 CJ 12 STF Dacia Logan MCV Confirmată Zgomot la frână',
        ]);
        expect(address()).toBe('/calendar?mechanicId=none');
      });
    });

    it('books for the day and the mechanic that it shows', async () => {
      const { user } = await open(calendarOf([]), { page: '/calendar?day=2027-01-13' });
      await user.selectOptions(screen.getByLabelText('Mecanic'), 'user-vlad');
      await waitFor(() => {
        expect(screen.getByRole('link', { name: 'Programează' }).getAttribute('href')).toBe(
          '/appointments/new?day=2027-01-13&mechanicId=user-vlad',
        );
      });
    });

    it('promises no room as long as nobody knows when the shop is open', async () => {
      await openApp('/calendar', { as: 'MECHANIC' });
      (await nextRequest('GET', CALENDAR)).flush(
        calendarOf([at('12:00', '13:00', { mechanic: IOANA })]),
      );
      loseConnection(await nextRequest('GET', HOURS));

      await waitFor(() => {
        expect(list()).toHaveLength(1);
      });
      expect(screen.queryByText('Loc liber')).toBeNull();
    });

    it('has no room on a day off, nor on a day when the shop is closed', async () => {
      await open(calendarOf([], { timeOff: [VLAD_OFF] }), {
        page: '/calendar?mechanicId=user-vlad',
      });
      expect(screen.getByText('Liber')).toBeTruthy();
      expect(screen.queryByText('Loc liber')).toBeNull();

      await reopen('/calendar?day=2027-01-17', 'MECHANIC');
      expect(screen.queryByText('Loc liber')).toBeNull();
    });
  });

  describe('on a phone without a signal', () => {
    const asOf = signal<number | undefined>(undefined);
    const ONLY_WITH_SIGNAL = 'Programul și zilele libere se văd doar cu semnal.';

    beforeEach(() => {
      asOf.set(Date.parse('2027-01-12T07:00:00Z'));
      TestBed.overrideProvider(OFFLINE_COPY, { useValue: { asOf, complete: signal(true) } });
    });

    it('promises no free hour, although it has known the hours of the shop', async () => {
      usePhone();
      asOf.set(undefined);
      await open(calendarOf([at('12:00', '13:00', { mechanic: IOANA })]));
      expect(screen.getAllByText('Loc liber')).toHaveLength(2);

      // The signal goes, and what the phone has kept answers.
      asOf.set(Date.parse('2027-01-12T07:00:00Z'));
      fireEvent(document, new Event('visibilitychange'));
      (await nextRequest('GET', CALENDAR)).flush(
        calendarOf([at('12:00', '13:00', { mechanic: IOANA })]),
      );
      expect(await screen.findByText(ONLY_WITH_SIGNAL)).toBeTruthy();
      expect(screen.queryByText('Loc liber')).toBeNull();
      expect(list()).toHaveLength(1);

      // Neither does it while the server is asked again.
      asOf.set(undefined);
      const again = await nextRequest('GET', CALENDAR);
      await drawn();
      expect(screen.queryByText('Loc liber')).toBeNull();
      again.flush(calendarOf([]));
      expect(await screen.findByText('Loc liber')).toBeTruthy();
      expect(screen.queryByText(ONLY_WITH_SIGNAL)).toBeNull();
    });

    it('shows the day without waiting for the hours of the shop, and offers no time to click', async () => {
      await openApp('/calendar', { as: 'MECHANIC' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([at('10:00', '11:00')]));
      await nextRequest('GET', HOURS);

      await waitFor(() => {
        expect(list()).toHaveLength(1);
      });
      expect(screen.queryByText('10:30', { selector: 'a' })).toBeNull();
    });

    it('says that a day is empty also to a reader whose phone knows no mechanic', async () => {
      usePhone();
      await openApp('/calendar', { as: 'READ_ONLY' });
      (await nextRequest('GET', CALENDAR)).flush(calendarOf([], { mechanics: [] }));

      expect(await screen.findByText('Nicio programare în ziua aceasta.')).toBeTruthy();
      expect(screen.queryByLabelText('Mecanic')).toBeNull();
    });

    it('says that other days need a signal', async () => {
      await openApp('/calendar?day=2027-01-16', { as: 'MECHANIC' });
      loseConnection(await nextRequest('GET', CALENDAR));

      expect(await screen.findByText('Ai nevoie de semnal pentru zilele acestea.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Încearcă din nou' })).toBeTruthy();
    });
  });

  // 10:00 in Bucharest is 08:00 UTC on 27 March and 07:00 UTC on the 28th. The other way round in October.
  describe.each(['Europe/Lisbon', 'Asia/Tokyo'])('in a browser in %s', (timeZone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', timeZone);
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
    });

    it.each([
      ['2027-03-27', '2027-03-28', 'duminică, 28 martie 2027'],
      ['2027-10-30', '2027-10-31', 'duminică, 31 octombrie 2027'],
    ])('shows ten o’clock on %s and on %s', async (saturday, sunday, sundayInWords) => {
      const { user } = await open(calendarOf([at('10:00', '11:00', { day: saturday })]), {
        page: `/calendar?day=${saturday}`,
      });
      expect(list()[0]).toMatch(/^10:00–11:00 /);

      await user.click(screen.getByRole('button', { name: 'Ziua următoare' }));
      const next = await nextRequest('GET', CALENDAR);
      expect(queryOf(next)).toEqual({ from: sunday, to: sunday });
      next.flush(calendarOf([at('10:00', '11:00', { day: sunday })]));
      await waitFor(() => {
        expect(title()).toBe(sundayInWords);
        expect(list()[0]).toMatch(/^10:00–11:00 /);
      });
    });

    it('goes by the day of the shop and not by its own', async () => {
      // Half past midnight in Romania on the 28th. In Lisbon it is still the 27th, in Tokyo half past seven.
      vi.setSystemTime(new Date('2027-03-27T22:30:00Z'));
      const { query } = await open(calendarOf([]));

      expect(query['from']).toBe('2027-03-28');
      expect(title()).toBe('Azi, duminică, 28 martie 2027');
    });
  });

  async function reopen(page: string, as: Role, calendar = calendarOf([])): Promise<void> {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    await open(calendar, { as, page });
  }
});
