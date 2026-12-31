import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, nextRequest, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { APPOINTMENT } from '../../../testing/records';
import { Appointment, AppointmentStatus, Role } from '../../core/api/models';
import { OFFLINE_COPY } from '../../core/device/offline-copy';

const ONE = '/api/v1/appointments/appointment-1';
const PAGE = '/appointments/appointment-1';

describe('the page of an appointment', () => {
  async function open(rest: Partial<Appointment> = {}, as: Role = 'MECHANIC'): Promise<UserEvent> {
    const user = await openApp(PAGE, { as });
    (await nextRequest('GET', ONE)).flush({ ...APPOINTMENT, ...rest });
    await screen.findByRole('heading', { level: 2 });
    return user;
  }

  const main = () => textOf(screen.getByRole('main'));

  it('says when, who, by whom and what', async () => {
    await open();

    expect(textOf(screen.getByRole('heading', { level: 2 }))).toMatch(
      /^marți, 12 ianuarie 2027\s?10:00–11:00$/,
    );
    expect(screen.getByRole('link', { name: /CJ 12 STF/ }).getAttribute('href')).toBe(
      '/vehicles/vehicle-logan',
    );
    expect(screen.getByRole('link', { name: 'Ștefan Țurcanu' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '0744 118 203' }).getAttribute('href')).toBe(
      'tel:0744118203',
    );
    expect(screen.getAllByRole('definition').map(textOf)).toEqual([
      'Ștefan Țurcanu',
      '0744 118 203',
      'Vlad Stănescu',
      'Zgomot la frână',
    ]);
    await waitFor(() => {
      expect(document.title).toBe('12 ian. 2027, 10:00 · CJ 12 STF · CarService');
    });
  });

  it('shows someone whose car is not known, and leads to where it is chosen', async () => {
    await open({
      vehicle: undefined,
      customer: undefined,
      mechanic: undefined,
      contactName: 'Radu Pop',
      contactPhone: '0755 111 222',
    });

    expect(main()).toContain('Mașină necunoscută');
    expect(main()).toContain('Radu Pop');
    expect(main()).toContain('Fără mecanic');
    expect(screen.getByRole('link', { name: 'Alege mașina' }).getAttribute('href')).toBe(
      `${PAGE}/edit`,
    );
    expect(screen.getByRole('link', { name: 'Începe lucrarea' }).getAttribute('href')).toBe(
      '/service-records/new?appointmentId=appointment-1',
    );
  });

  it.each<[AppointmentStatus, string]>([
    ['REQUESTED', 'Confirmă'],
    ['CANCELLED', 'Confirmă'],
    ['NO_SHOW', 'Confirmă'],
  ])('offers to confirm one that is %s', async (status, name) => {
    await open({ status });

    expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Începe lucrarea' })).toBeNull();
  });

  it.each<AppointmentStatus>(['CONFIRMED', 'IN_SHOP', 'DONE'])(
    'offers to start the job of one that is %s',
    async (status) => {
      await open({ status });

      expect(screen.getByRole('link', { name: 'Începe lucrarea' }).getAttribute('href')).toBe(
        '/vehicles/vehicle-logan/service-records/new?appointmentId=appointment-1',
      );
    },
  );

  it('leads to the job once there is one, also for those who only read', async () => {
    await open({ status: 'DONE', serviceRecordId: 'record-oil' }, 'READ_ONLY');

    expect(screen.getByRole('link', { name: 'Vezi lucrarea' }).getAttribute('href')).toBe(
      '/service-records/record-oil',
    );
    expect(within(screen.getByRole('main')).queryByRole('button')).toBeNull();
  });

  it('confirms, sends all of it back and shows how it is now', async () => {
    const user = await open({ status: 'REQUESTED' });
    await user.click(screen.getByRole('button', { name: 'Confirmă' }));

    const change = await nextRequest('PUT', ONE);
    expect(bodyOf(change)).toEqual({
      day: '2027-01-12',
      startTime: '10:00',
      endTime: '11:00',
      status: 'CONFIRMED',
      mechanicId: 'user-vlad',
      vehicleId: 'vehicle-logan',
      notes: 'Zgomot la frână',
      version: 3,
    });
    change.flush({ ...APPOINTMENT, version: 4 });
    (await nextRequest('GET', ONE)).flush({ ...APPOINTMENT, version: 4 });
    await waitFor(() => {
      expect(main()).toContain('Confirmată');
      expect(screen.getByRole('link', { name: 'Începe lucrarea' })).toBeTruthy();
    });
  });

  it('keeps the name of a stranger when only the state changes', async () => {
    const user = await open({
      vehicle: undefined,
      customer: undefined,
      contactName: 'Radu Pop',
      contactPhone: '0755 111 222',
    });
    await user.click(screen.getByRole('button', { name: 'A venit' }));

    expect(bodyOf(await nextRequest('PUT', ONE))).toMatchObject({
      status: 'IN_SHOP',
      contactName: 'Radu Pop',
      contactPhone: '0755 111 222',
    });
  });

  it('says what to do when the hour is taken by now', async () => {
    const user = await open({ status: 'REQUESTED' });
    await user.click(screen.getByRole('button', { name: 'Confirmă' }));
    refuse(await nextRequest('PUT', ONE), 409, 'MECHANIC_BUSY', {
      fields: { startTime: 'TAKEN' },
    });

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Vlad Stănescu are deja altceva la ora asta. Mută programarea sau alege alt mecanic.',
    );
    expect(main()).toContain('Cerută');
  });

  it('shows what a colleague has changed meanwhile', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'A venit' }));
    refuse(await nextRequest('PUT', ONE), 409, 'STALE_VERSION');
    (await nextRequest('GET', ONE)).flush({ ...APPOINTMENT, startTime: '09:00', version: 4 });

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Altcineva a schimbat programarea între timp. Acum o vezi așa cum este.',
    );
    await waitFor(() => {
      expect(main()).toContain('09:00–11:00');
    });
    await user.click(screen.getByRole('button', { name: 'A venit' }));
    expect(bodyOf(await nextRequest('PUT', ONE))).toMatchObject({ version: 4 });
  });

  it('asks before it cancels, and promises nothing as long as it does not know what the customer hears', async () => {
    const user = await open();
    await user.click(screen.getByRole('button', { name: 'Anulează' }));
    const question = await screen.findByRole('alertdialog', {
      name: 'Anulezi programarea din 12 ian. 2027, ora 10:00?',
    });
    expect(textOf(question)).toContain(
      'Ora se eliberează. Nu știm acum dacă îi putem scrie clientului. Sună-l.',
    );
    await user.click(within(question).getByRole('button', { name: 'Anulează programarea' }));

    expect(bodyOf(await nextRequest('PUT', ONE))).toMatchObject({ status: 'CANCELLED' });
  });

  it('has the rest in a menu on a phone', async () => {
    usePhone();
    const user = await open({}, 'OWNER');
    await user.click(screen.getByRole('button', { name: 'Mai multe acțiuni' }));
    const menu = await screen.findByRole('dialog');
    expect(within(menu).getAllByRole('button').map(textOf)).toEqual([
      'Mută',
      'A venit',
      'Gata',
      'Nu a venit',
      'Jurnalul fișei',
      'Anulează',
      'Renunță',
    ]);

    await user.click(within(menu).getByRole('button', { name: 'Mută' }));
    await waitFor(() => {
      expect(address()).toBe(`${PAGE}/edit`);
    });
  });

  describe('on a phone without a signal', () => {
    const asOf = signal<number | undefined>(undefined);
    const NEEDS_SIGNAL = 'Ca să schimbi programarea ai nevoie de semnal.';

    beforeEach(() => {
      usePhone();
      asOf.set(Date.parse('2027-01-12T07:00:00Z'));
      TestBed.overrideProvider(OFFLINE_COPY, { useValue: { asOf, complete: signal(true) } });
    });

    it('lets people start the job and nothing else, until there is one again', async () => {
      await open();
      expect(screen.getByRole('link', { name: 'Începe lucrarea' })).toBeTruthy();
      expect(screen.getByText(NEEDS_SIGNAL)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Mai multe acțiuni' })).toBeNull();

      asOf.set(undefined);
      (await nextRequest('GET', ONE)).flush(APPOINTMENT);
      expect(await screen.findByRole('button', { name: 'Mai multe acțiuni' })).toBeTruthy();
      expect(screen.queryByText(NEEDS_SIGNAL)).toBeNull();
    });

    it('does not offer to confirm', async () => {
      await open({ status: 'REQUESTED' });

      expect(screen.queryByRole('button', { name: 'Confirmă' })).toBeNull();
    });

    it('has nothing to say about changes to those who only read', async () => {
      await open({}, 'READ_ONLY');

      expect(screen.queryByText(NEEDS_SIGNAL)).toBeNull();
    });
  });

  it('says so when there is no such appointment', async () => {
    await openApp(PAGE, { as: 'MECHANIC' });
    refuse(await nextRequest('GET', ONE), 404, 'APPOINTMENT_NOT_FOUND');

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Programarea nu există sau a fost ștearsă.',
    );
    expect(screen.queryByRole('link', { name: 'Începe lucrarea' })).toBeNull();
  });
});
