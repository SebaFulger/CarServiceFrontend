import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, keyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { address, drawn, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { APPOINTMENT, calendarOf, pageOf, SETTINGS, VEHICLE } from '../../../testing/records';
import { Appointment, Role } from '../../core/api/models';
import { OFFLINE_COPY } from '../../core/device/offline-copy';

const APPOINTMENTS = '/api/v1/appointments';
const ONE = `${APPOINTMENTS}/appointment-1`;

function at(startTime: string, endTime: string, rest: Partial<Appointment> = {}): Appointment {
  return { ...APPOINTMENT, id: `at-${startTime}`, startTime, endTime, ...rest };
}

describe('the form of an appointment', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-11T08:15:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  const input = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);
  const main = () => textOf(screen.getByRole('main'));

  function put(label: string, value: string): void {
    fireEvent.input(input(label), { target: { value } });
    fireEvent.blur(input(label));
  }

  async function open(
    page: string,
    { as = 'MECHANIC', day = [] }: { as?: Role; day?: readonly Appointment[] } = {},
  ): Promise<UserEvent> {
    const user = await openApp(page, { as });
    (await nextRequest('GET', '/api/v1/shop/settings')).flush(SETTINGS);
    (await nextRequest('GET', APPOINTMENTS)).flush(calendarOf(day));
    await screen.findByRole('button', { name: 'Salvează programarea' });
    await drawn();
    return user;
  }

  async function openToChange(appointment: Appointment, day = [appointment]): Promise<UserEvent> {
    const user = await openApp(`/appointments/${appointment.id}/edit`, { as: 'OWNER' });
    (await nextRequest('GET', `${APPOINTMENTS}/${appointment.id}`)).flush(appointment);
    (await nextRequest('GET', '/api/v1/shop/settings')).flush(SETTINGS);
    (await nextRequest('GET', APPOINTMENTS)).flush(calendarOf(day));
    await screen.findByRole('button', { name: 'Salvează programarea' });
    await drawn();
    return user;
  }

  const save = (user: UserEvent) =>
    user.click(screen.getByRole('button', { name: 'Salvează programarea' }));

  describe('on a phone', () => {
    const asOf = signal<number | undefined>(undefined);
    const NEEDS_SIGNAL =
      'Ca să programezi ai nevoie de semnal: doar serverul știe dacă ora e liberă.';
    const saveButton = () => screen.queryByRole('button', { name: 'Salvează programarea' });

    beforeEach(() => {
      asOf.set(undefined);
      TestBed.overrideProvider(OFFLINE_COPY, { useValue: { asOf, complete: signal(true) } });
    });

    it.each([
      ['/appointments/new', NEEDS_SIGNAL],
      ['/appointments/appointment-1/edit', 'Ca să schimbi programarea ai nevoie de semnal.'],
    ])(
      'says on %s that there is no signal before anybody types, and shows the form once there is one',
      async (page, text) => {
        asOf.set(Date.parse('2027-01-11T07:00:00Z'));
        const user = await openApp(page, { as: 'MECHANIC' });
        if (page.endsWith('/edit')) {
          (await nextRequest('GET', ONE)).flush(APPOINTMENT);
        }
        loseConnection(await nextRequest('GET', '/api/v1/shop/settings'));
        expect(textOf(await screen.findByRole('alert'))).toContain(text);
        expect(saveButton()).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
        (await nextRequest('GET', '/api/v1/shop/settings')).flush(SETTINGS);
        asOf.set(undefined);
        await waitFor(() => {
          expect(saveButton()).toBeTruthy();
        });
      },
    );

    it('keeps what is typed when the signal goes, and says nothing about free hours any more', async () => {
      const user = await open('/appointments/new?day=2027-01-12&startTime=10:00');
      expect(main()).toContain('Ioana Șerban nu are nimic în ziua aceasta.');
      await user.selectOptions(input('Mecanic'), 'user-vlad');
      await user.type(input(/Ce are de făcut/), 'Frâne');

      asOf.set(Date.parse('2027-01-11T07:00:00Z'));
      put('Ziua', '2027-01-13');
      (await nextRequest('GET', APPOINTMENTS)).flush(calendarOf([], { mechanics: [] }));

      expect(textOf(await screen.findByRole('alert'))).toBe(NEEDS_SIGNAL);
      expect(input(/Ce are de făcut/).value).toBe('Frâne');
      await waitFor(() => {
        expect(main()).not.toContain('nu are nimic');
      });
      // The phone does not know the whole team.
      expect(input('Mecanic').value).toBe('user-vlad');
    });
  });

  it('books a car that is found by its plate, and shows the appointment', async () => {
    const user = await open('/appointments/new?day=2027-01-12&startTime=10:00');
    expect(input('Ziua').value).toBe('2027-01-12');
    expect(screen.getByText('marți, 12 ianuarie 2027')).toBeTruthy();
    expect([input('De la').value, input('Până la').value]).toEqual(['10:00', '11:00']);
    // A mechanic answers the phone and books for themselves.
    expect(input('Mecanic').value).toBe('user-ioana');

    await user.click(screen.getByRole('combobox', { name: 'Mașina' }));
    (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([VEHICLE]));
    await user.click(await screen.findByRole('option', { name: /CJ 12 STF/ }));
    await user.type(input(/Ce are de făcut/), 'Zgomot la frână');
    await save(user);

    const booking = await nextRequest('POST', APPOINTMENTS);
    expect(bodyOf(booking)).toEqual({
      day: '2027-01-12',
      startTime: '10:00',
      endTime: '11:00',
      status: 'CONFIRMED',
      mechanicId: 'user-ioana',
      vehicleId: 'vehicle-logan',
      notes: 'Zgomot la frână',
    });
    booking.flush(APPOINTMENT);
    await waitFor(() => {
      expect(address()).toBe('/appointments/appointment-1');
    });
  });

  it('begins with the car it was opened from, and with nobody for an owner', async () => {
    await openApp('/appointments/new?vehicleId=vehicle-logan', { as: 'OWNER' });
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);

    expect(await screen.findByText('CJ 12 STF')).toBeTruthy();
    expect(input('Mecanic').value).toBe('');
    expect(input('Ziua').value).toBe('2027-01-11');
    // Nobody saves an hour that they have not said.
    expect([input('De la').value, input('Până la').value]).toEqual(['', '']);
  });

  it('takes a name if nobody knows the car yet, and a request that is not promised', async () => {
    const user = await open('/appointments/new?startTime=14:00', { as: 'OWNER' });
    await user.click(screen.getByRole('button', { name: 'Nu știu mașina încă' }));
    await waitFor(() => {
      expect(document.activeElement).toBe(input('Numele clientului'));
    });
    await user.keyboard('Radu Pop');
    await user.type(input(/Telefon/), '0755 111 222');
    await user.click(screen.getByRole('checkbox', { name: /^Confirmată cu clientul/ }));
    await save(user);

    expect(bodyOf(await nextRequest('POST', APPOINTMENTS))).toEqual({
      day: '2027-01-11',
      startTime: '14:00',
      endTime: '15:00',
      status: 'REQUESTED',
      contactName: 'Radu Pop',
      contactPhone: '0755 111 222',
    });
  });

  it('goes back to the list of cars, and then asks for one', async () => {
    const user = await open('/appointments/new?startTime=14:00');
    await user.click(screen.getByRole('button', { name: 'Nu știu mașina încă' }));
    await user.click(await screen.findByRole('button', { name: 'Alege mașina din listă' }));
    const picker = await screen.findByRole('combobox', { name: 'Mașina' });
    await waitFor(() => {
      expect(document.activeElement).toBe(picker);
    });
    await save(user);

    await waitFor(() => {
      expect(mistakeIn(picker)).toBe('Alege mașina din listă.');
    });
  });

  it('moves the end along with the start, by as long as it takes', async () => {
    await open('/appointments/new?startTime=10:00');
    put('De la', '13:30');
    expect(input('Până la').value).toBe('14:30');

    put('Până la', '16:00');
    put('De la', '08:00');
    expect(input('Până la').value).toBe('10:30');

    // An appointment ends on its day.
    put('De la', '22:45');
    expect(input('Până la').value).toBe('23:59');
    put('De la', '09:00');
    expect(input('Până la').value).toBe('11:30');
  });

  it('refuses an end that is not after the start', async () => {
    await open('/appointments/new?startTime=10:00');
    put('Până la', '10:00');

    await waitFor(() => {
      expect(mistakeIn(input('Până la'))).toBe('Trebuie să fie după „De la”.');
    });
  });

  it('shows what the mechanic has on that day, and looks again for another day', async () => {
    const user = await open('/appointments/new?startTime=10:00', {
      day: [
        at('09:00', '10:00', { day: '2027-01-11' }),
        at('11:00', '12:00', { day: '2027-01-11', status: 'REQUESTED' }),
        at('13:00', '14:00', { day: '2027-01-11', status: 'CANCELLED' }),
      ],
    });
    expect(screen.getByText('Ioana Șerban nu are nimic în ziua aceasta.')).toBeTruthy();

    await user.selectOptions(input('Mecanic'), 'user-vlad');
    const list = (await screen.findByText('Vlad Stănescu are în ziua aceasta:')).parentElement;
    expect(within(list ?? document.body).getAllByRole('listitem')).toHaveLength(2);
    expect(textOf(list ?? document.body)).toMatch(/09:00–10:00.*11:00–12:00.*Cerută/);

    put('Ziua', '2027-01-12');
    const next = await nextRequest('GET', APPOINTMENTS);
    expect(queryOf(next)).toEqual({ from: '2027-01-12', to: '2027-01-12' });
    next.flush(
      calendarOf([], {
        timeOff: [
          {
            id: 'off-1',
            mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
            fromDay: '2027-01-12',
            toDay: '2027-01-12',
          },
        ],
      }),
    );
    expect(await screen.findByText('Vlad Stănescu are liber în ziua aceasta.')).toBeTruthy();
    expect(input('Mecanic').value).toBe('user-vlad');
  });

  it('can be saved when the day could not be loaded, and tries that again', async () => {
    const user = await openApp('/appointments/new?startTime=10:00', { as: 'MECHANIC' });
    loseConnection(await nextRequest('GET', APPOINTMENTS));
    await screen.findByText(/^Nu am putut încărca programările/);
    expect(input('Mecanic').value).toBe('user-ioana');

    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', APPOINTMENTS)).flush(calendarOf([]));
    expect(await screen.findByText('Ioana Șerban nu are nimic în ziua aceasta.')).toBeTruthy();
  });

  it.each([
    ['17:00', true],
    ['16:00', false],
    ['07:30', true],
    ['08:00', false],
  ])('at %s says whether the shop is closed: %s', async (startTime, isClosed) => {
    await open(`/appointments/new?day=2027-01-12&startTime=${startTime}`);

    expect(main().includes('Service-ul e închis la ora asta. Poți salva oricum.')).toBe(isClosed);
  });

  it('warns on a Sunday, and still saves', async () => {
    const user = await open('/appointments/new?day=2027-01-17&startTime=10:00');
    expect(main()).toContain('Service-ul e închis la ora asta. Poți salva oricum.');
    await user.click(screen.getByRole('button', { name: 'Nu știu mașina încă' }));
    await user.type(await screen.findByLabelText('Numele clientului'), 'Radu');
    await save(user);

    expect(bodyOf(await nextRequest('POST', APPOINTMENTS))).toMatchObject({ day: '2027-01-17' });
  });

  describe('when somebody else was faster', () => {
    async function openTyped(): Promise<UserEvent> {
      const user = await open('/appointments/new?day=2027-01-12&startTime=10:00', { as: 'OWNER' });
      await user.click(screen.getByRole('button', { name: 'Nu știu mașina încă' }));
      await user.type(await screen.findByLabelText('Numele clientului'), 'Radu Pop');
      await user.type(input(/Ce are de făcut/), 'Revizie');
      await user.selectOptions(input('Mecanic'), 'user-vlad');
      await save(user);
      refuse(await nextRequest('POST', APPOINTMENTS), 409, 'MECHANIC_BUSY', {
        fields: { startTime: 'TAKEN' },
      });
      return user;
    }

    it('says so at the time, loads the day again and loses nothing', async () => {
      const user = await openTyped();
      await waitFor(() => {
        expect(mistakeIn(input('De la'))).toBe('Vlad Stănescu are deja o mașină la ora asta.');
        expect(document.activeElement).toBe(input('De la'));
      });
      (await nextRequest('GET', APPOINTMENTS)).flush(calendarOf([at('09:30', '10:30')]));
      const list = (await screen.findByText('Vlad Stănescu are în ziua aceasta:')).parentElement;
      expect(textOf(list ?? document.body)).toMatch(/09:30–10:30/);
      expect(screen.queryByRole('alert')).toBeNull();

      expect(input('Numele clientului').value).toBe('Radu Pop');
      expect(input(/Ce are de făcut/).value).toBe('Revizie');
      expect([input('Ziua').value, input('De la').value, input('Până la').value]).toEqual([
        '2027-01-12',
        '10:00',
        '11:00',
      ]);

      put('De la', '10:30');
      await waitFor(() => {
        expect(mistakeIn(input('De la'))).toBeUndefined();
      });
      await save(user);
      expect(bodyOf(await nextRequest('POST', APPOINTMENTS))).toMatchObject({
        startTime: '10:30',
        endTime: '11:30',
        mechanicId: 'user-vlad',
        contactName: 'Radu Pop',
      });
    });

    it('takes it back for another mechanic, and keeps the end that was typed', async () => {
      const user = await openTyped();
      await waitFor(() => {
        expect(mistakeIn(input('De la'))).toBeTruthy();
      });
      put('Până la', '10:45');
      expect(input('Până la').value).toBe('10:45');
      await waitFor(() => {
        expect(mistakeIn(input('De la'))).toBeUndefined();
      });

      await user.selectOptions(input('Mecanic'), 'user-ioana');
      await save(user);
      expect(bodyOf(await nextRequest('POST', APPOINTMENTS))).toMatchObject({
        mechanicId: 'user-ioana',
        endTime: '10:45',
      });
    });

    it('names a day off as the reason if that is what it is', async () => {
      await openTyped();
      (await nextRequest('GET', APPOINTMENTS)).flush(
        calendarOf([], {
          timeOff: [
            {
              id: 'off-1',
              mechanic: { id: 'user-vlad', fullName: 'Vlad Stănescu' },
              fromDay: '2027-01-12',
              toDay: '2027-01-13',
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(mistakeIn(input('De la'))).toBe('Vlad Stănescu are liber în ziua aceasta.');
      });
    });
  });

  it('sends a repeat with the same key, so that a lost answer books nothing twice', async () => {
    const user = await open('/appointments/new?startTime=14:00');
    await user.click(screen.getByRole('button', { name: 'Nu știu mașina încă' }));
    await user.type(await screen.findByLabelText('Numele clientului'), 'Radu');
    await save(user);
    const first = await nextRequest('POST', APPOINTMENTS);
    const key = keyOf(first);
    loseConnection(first);
    await screen.findByRole('alert');
    await save(user);

    expect(keyOf(await nextRequest('POST', APPOINTMENTS))).toBe(key);
  });

  it('moves an appointment and sends all of it back', async () => {
    const user = await openToChange(APPOINTMENT, [APPOINTMENT]);
    // It is not in its own way.
    expect(screen.getByText('Vlad Stănescu nu are nimic în ziua aceasta.')).toBeTruthy();
    put('Ziua', '2027-01-13');
    put('De la', '15:00');
    await save(user);

    const change = await nextRequest('PUT', ONE);
    expect(bodyOf(change)).toEqual({
      day: '2027-01-13',
      startTime: '15:00',
      endTime: '16:00',
      status: 'CONFIRMED',
      mechanicId: 'user-vlad',
      vehicleId: 'vehicle-logan',
      notes: 'Zgomot la frână',
      version: 3,
    });
  });

  it('leaves the state alone where it is no question of having asked the customer', async () => {
    const user = await openToChange({ ...APPOINTMENT, status: 'IN_SHOP' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    put('Până la', '12:30');
    await save(user);

    expect(bodyOf(await nextRequest('PUT', ONE))).toMatchObject({
      status: 'IN_SHOP',
      endTime: '12:30',
    });
  });

  it('keeps a day that has passed, but moves nothing into the past', async () => {
    await openToChange({ ...APPOINTMENT, day: '2027-01-08' });
    await screen.findByText('vineri, 8 ianuarie 2027');
    put('Ziua', '2027-01-07');
    await waitFor(() => {
      expect(mistakeIn(input('Ziua'))).toBe('Alege o zi de azi înainte, din următorii doi ani.');
    });
    put('Ziua', '2027-01-08');
    await waitFor(() => {
      expect(mistakeIn(input('Ziua'))).toBeUndefined();
    });
  });

  it('is closed to those who only read', async () => {
    await openApp('/appointments/new', { as: 'READ_ONLY' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
  });

  describe.each(['Europe/Lisbon', 'Asia/Tokyo'])('in a browser in %s', (timeZone) => {
    beforeEach(() => {
      vi.stubEnv('TZ', timeZone);
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
    });

    it.each(['2027-03-27', '2027-03-28', '2027-10-30', '2027-10-31'])(
      'books ten o’clock on %s as ten o’clock',
      async (day) => {
        const user = await open(`/appointments/new?day=${day}`);
        put('De la', '10:00');
        await user.click(screen.getByRole('button', { name: 'Nu știu mașina încă' }));
        await user.type(await screen.findByLabelText('Numele clientului'), 'Radu');
        await save(user);

        expect(bodyOf(await nextRequest('POST', APPOINTMENTS))).toMatchObject({
          day,
          startTime: '10:00',
          endTime: '11:00',
        });
      },
    );

    it('explains an hour that the clock of the shop skips', async () => {
      const user = await open('/appointments/new?day=2027-03-28&startTime=03:30');
      await user.click(screen.getByRole('button', { name: 'Nu știu mașina încă' }));
      await user.type(await screen.findByLabelText('Numele clientului'), 'Radu');
      await save(user);
      refuse(await nextRequest('POST', APPOINTMENTS), 400, 'VALIDATION_FAILED', {
        fields: { startTime: 'OUT_OF_RANGE' },
      });

      await waitFor(() => {
        expect(mistakeIn(input('De la'))).toBe(
          'Ora aceasta nu există: în noaptea aceea ceasul se dă înainte.',
        );
      });
    });
  });
});
