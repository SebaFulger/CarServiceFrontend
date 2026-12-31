import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { fireEvent, screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, keyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { APPOINTMENT, calendarOf } from '../../../testing/records';
import { OFFLINE_COPY } from '../../core/device/offline-copy';

const CALENDAR = '/api/v1/appointments';
const TIME_OFF = '/api/v1/time-off';

describe('the form for days off', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-11T08:15:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const input = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);

  function put(label: string, value: string): void {
    fireEvent.input(input(label), { target: { value } });
    fireEvent.blur(input(label));
  }

  async function open(page = '/time-off/new?day=2027-01-12'): Promise<UserEvent> {
    const user = await openApp(page, { as: 'OWNER' });
    (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
    await screen.findByRole('option', { name: 'Vlad Stănescu' });
    return user;
  }

  const save = (user: UserEvent) =>
    user.click(screen.getByRole('button', { name: 'Salvează zilele libere' }));

  it('notes them once, also if the first answer is lost', async () => {
    const user = await open();
    await user.selectOptions(input('Cine'), 'Vlad Stănescu');
    await save(user);
    const first = await nextRequest('POST', TIME_OFF);
    loseConnection(first);

    await screen.findByRole('alert');
    await save(user);
    expect(keyOf(await nextRequest('POST', TIME_OFF))).toBe(keyOf(first));
  });

  it('notes some days for a colleague and goes back to the calendar', async () => {
    const user = await open();
    expect([input('Prima zi').value, input('Ultima zi').value]).toEqual([
      '2027-01-12',
      '2027-01-12',
    ]);
    await user.selectOptions(input('Cine'), 'Vlad Stănescu');
    put('Ultima zi', '2027-01-15');
    const days = await nextRequest('GET', CALENDAR);
    expect(queryOf(days)).toEqual({ from: '2027-01-12', to: '2027-01-15' });
    days.flush(calendarOf([]));
    await user.type(input(/Motiv/), 'Concediu');
    await save(user);

    const request = await nextRequest('POST', TIME_OFF);
    expect(bodyOf(request)).toEqual({
      mechanicId: 'user-vlad',
      fromDay: '2027-01-12',
      toDay: '2027-01-15',
      notes: 'Concediu',
    });
    request.flush({ id: 'off-1', fromDay: '2027-01-12', toDay: '2027-01-15' });
    await waitFor(() => {
      expect(address()).toBe('/calendar');
    });
  });

  it('closes the whole shop, and says what that means', async () => {
    const user = await open();
    await user.selectOptions(input('Cine'), 'Tot service-ul');
    expect(await screen.findByText(/^Calendarul arată că e închis/)).toBeTruthy();
    await save(user);

    expect(bodyOf(await nextRequest('POST', TIME_OFF))).toEqual({
      fromDay: '2027-01-12',
      toDay: '2027-01-12',
    });
  });

  it('asks who, because nobody is meant by accident', async () => {
    const user = await open();
    await save(user);

    await waitFor(() => {
      expect(mistakeIn(input('Cine'))).toBe('Alege un coleg sau tot service-ul.');
    });
  });

  it('moves the last day along, also over the night when the clocks change', async () => {
    await open();
    put('Ultima zi', '2027-01-14');
    put('Prima zi', '2027-03-27');

    expect(input('Ultima zi').value).toBe('2027-03-29');
  });

  it('takes sixty days and no more, and none that are over', async () => {
    await open();
    put('Ultima zi', '2027-03-12');
    expect(mistakeIn(input('Ultima zi'))).toBeUndefined();
    for (const day of ['2027-03-13', '2027-01-11']) {
      put('Ultima zi', day);
      await waitFor(() => {
        expect(mistakeIn(input('Ultima zi'))).toMatch(/cel mult 60 de zile/);
      });
      put('Ultima zi', '2027-01-13');
      await waitFor(() => {
        expect(mistakeIn(input('Ultima zi'))).toBeUndefined();
      });
    }
  });

  it('lists what has to be moved first, and keeps what was typed', async () => {
    const user = await open();
    await user.selectOptions(input('Cine'), 'Vlad Stănescu');
    await user.type(input(/Motiv/), 'Concediu');
    await save(user);
    refuse(await nextRequest('POST', TIME_OFF), 409, 'MECHANIC_BUSY', {
      fields: { fromDay: 'TAKEN' },
    });
    (await nextRequest('GET', CALENDAR)).flush(
      calendarOf([APPOINTMENT, { ...APPOINTMENT, id: 'asked', status: 'REQUESTED' }]),
    );

    await waitFor(() => {
      expect(mistakeIn(input('Prima zi'))).toBe(
        'Vlad Stănescu are ceva în calendar în zilele acestea. Mută întâi programările.',
      );
    });
    const list = (await screen.findByText('De mutat: Vlad Stănescu')).parentElement;
    const links = within(list ?? document.body).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/appointments/appointment-1']);
    expect(textOf(links[0])).toMatch(/mar., 12 ian., 10:00.*CJ 12 STF/);
    expect(input(/Motiv/).value).toBe('Concediu');

    await user.selectOptions(input('Cine'), 'Tot service-ul');
    await waitFor(() => {
      expect(mistakeIn(input('Prima zi'))).toBeUndefined();
    });
  });

  it('says on a phone without a signal that it needs one, but keeps what is typed', async () => {
    const asOf = signal<number | undefined>(Date.parse('2027-01-11T07:00:00Z'));
    TestBed.overrideProvider(OFFLINE_COPY, { useValue: { asOf, complete: signal(true) } });
    await openApp('/time-off/new', { as: 'OWNER' });
    (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
    expect(textOf(await screen.findByRole('alert'))).toContain(
      'Ca să pui zile libere ai nevoie de semnal.',
    );
    expect(screen.queryByRole('button', { name: 'Salvează zilele libere' })).toBeNull();

    asOf.set(undefined);
    (await nextRequest('GET', CALENDAR)).flush(calendarOf([]));
    fireEvent.input(await screen.findByLabelText(/Motiv/), { target: { value: 'Concediu' } });
    asOf.set(Date.parse('2027-01-11T07:00:00Z'));
    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Ca să pui zile libere ai nevoie de semnal.',
    );
    expect(input(/Motiv/).value).toBe('Concediu');
  });

  it('is for owners', async () => {
    await openApp('/time-off/new', { as: 'MECHANIC' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
  });
});
