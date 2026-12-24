import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import {
  bodyOf,
  currentUser,
  loseConnection,
  nextRequest,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { address, openApp, textOf } from '../../../testing/open-app';
import { NO_RECORDS, NO_VEHICLES, pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { AppRestart } from '../../core/layout/app-restart';

const VEHICLES = '/api/v1/vehicles';
const VEHICLE_URL = `${VEHICLES}/vehicle-logan`;
const EDIT = '/vehicles/vehicle-logan/edit';

describe('VehicleForm', () => {
  function input(label: string | RegExp): HTMLInputElement {
    return screen.getByLabelText<HTMLInputElement>(label);
  }

  async function openNew(address = '/vehicles/new') {
    const user = await openApp(address, { as: 'MECHANIC' });
    await screen.findByRole('heading', { name: 'Mașină nouă' });
    return user;
  }

  async function openEdit() {
    const user = await openApp(EDIT, { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await screen.findByLabelText('Număr de înmatriculare');
    return user;
  }

  function save(): HTMLElement {
    return screen.getByRole('button', { name: 'Salvează mașina' });
  }

  /** True if the browser would ask before it closes or reloads the page. */
  function browserAsks(): boolean {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }

  it('adds a vehicle and opens its sheet', async () => {
    const user = await openNew();
    await user.type(input('Număr de înmatriculare'), 'cj-12-stf');
    await user.type(input('Marcă'), 'Dacia');
    await user.type(input('Model'), ' Logan  MCV');
    await user.click(save());

    const create = await nextRequest('POST', VEHICLES);
    expect(bodyOf(create)).toEqual({
      licensePlate: 'cj-12-stf',
      brand: 'Dacia',
      model: 'Logan MCV',
    });
    create.flush(VEHICLE);

    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan');
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('starts with the plate that was searched for', async () => {
    await openNew('/vehicles/new?plate=cj%2012%20stf');

    expect(input('Număr de înmatriculare').value).toBe('cj 12 stf');
  });

  it('shows what is there and sends the version with the changes', async () => {
    const user = await openEdit();
    expect(screen.getByRole('heading', { name: 'Modifică mașina' })).toBeTruthy();
    expect(input('Număr de înmatriculare').value).toBe('CJ 12 STF');
    expect(input(/An de fabricație/).value).toBe('2017');

    await user.clear(input(/An de fabricație/));
    await user.clear(input(/Telefon/));
    await user.click(save());

    const update = await nextRequest('PUT', VEHICLE_URL);
    expect(bodyOf(update)).toEqual({
      licensePlate: 'CJ 12 STF',
      brand: 'Dacia',
      model: 'Logan MCV',
      vin: 'UU1KSD0A658123456',
      customerName: 'Ștefan Țurcanu',
      version: 3,
    });
    update.flush({ ...VEHICLE, version: 4 });
    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan');
    });
  });

  it.each([
    ['Număr de înmatriculare', '-', 'Scrie între 2 și 12 litere și cifre.'],
    [/An de fabricație/, '19', 'Scrie anul cu patru cifre.'],
    [/An de fabricație/, '1899', 'Scrie un an între 1900 și anul viitor.'],
    [/VIN/, 'UU1KSD0A65812345O', 'VIN-ul are 17 caractere, fără literele I, O și Q.'],
    [/Telefon/, 'sună dimineața', 'Scrie numărul cu cifre, de exemplu 0744 123 456.'],
    ['Marcă', 'x'.repeat(61), 'Scrie cel mult 60 de caractere.'],
  ])('explains a mistake in %s when the field is left', async (label, typed, text) => {
    const user = await openNew();
    await user.type(input(label), typed);
    expect(screen.queryByText(text)).toBeNull();

    await user.tab();

    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('counts the next year in the calendar of the shop', async () => {
    // Half past midnight on New Year's Day in Romania.
    vi.stubEnv('TZ', 'UTC');
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T22:30:00Z') });
    onTestFinished(() => {
      vi.unstubAllEnvs();
      vi.useRealTimers();
    });
    const user = await openNew();
    await user.type(input('Număr de înmatriculare'), 'cj 12 stf');
    await user.type(input('Marcă'), 'Dacia');
    await user.type(input('Model'), 'Logan');
    await user.type(input(/An de fabricație/), '2028');
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', VEHICLES))).toMatchObject({ year: 2028 });
  });

  it('accepts what people really write', async () => {
    const user = await openNew();
    await user.type(input('Număr de înmatriculare'), 'M-ÜX 123');
    await user.type(input('Marcă'), 'Škoda');
    await user.type(input('Model'), 'Octavia');
    await user.type(input(/VIN/), 'uu1ksd0a-6581 23456');
    await user.type(input(/Telefon/), '+40 (744) 118.203');
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', VEHICLES))).toMatchObject({
      licensePlate: 'M-ÜX 123',
      vin: 'uu1ksd0a-6581 23456',
      customerPhone: '+40 (744) 118.203',
    });
  });

  it.each([
    ['LICENSE_PLATE_TAKEN', 'licensePlate', 'Număr de înmatriculare', /cu acest număr/],
    ['VIN_TAKEN', 'vin', /VIN/, /cu acest VIN/],
  ])('puts %s next to its field and keeps the rest', async (code, field, label, text) => {
    const user = await openEdit();
    await user.type(input('Model'), ' II');
    await user.click(save());

    refuse(await nextRequest('PUT', VEHICLE_URL), 409, code, { fields: { [field]: 'TAKEN' } });

    expect(await screen.findByText(text)).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(input(label));
    });
    expect(input('Model').value).toBe('Logan MCV II');
  });

  it('keeps what was typed when someone else saved first, until the user gives it up', async () => {
    const user = await openEdit();
    await user.clear(input('Model'));
    await user.type(input('Model'), 'Duster');
    await user.click(save());
    refuse(await nextRequest('PUT', VEHICLE_URL), 409, 'STALE_VERSION');

    expect(textOf(await screen.findByRole('alert'))).toContain('Altcineva a salvat modificări');
    expect(input('Model').value).toBe('Duster');

    await user.click(screen.getByRole('button', { name: 'Încarcă varianta salvată' }));
    (await nextRequest('GET', VEHICLE_URL)).flush({ ...VEHICLE, model: 'Sandero', version: 4 });
    await waitFor(() => {
      expect(input('Model').value).toBe('Sandero');
    });

    await user.click(save());
    expect(bodyOf(await nextRequest('PUT', VEHICLE_URL))).toMatchObject({ version: 4 });
  });

  it('keeps the form when the connection drops', async () => {
    const user = await openEdit();
    await user.click(save());

    loseConnection(await nextRequest('PUT', VEHICLE_URL));

    expect(textOf(await screen.findByRole('alert'))).toContain('Verifică internetul');
    expect(input('Model').value).toBe('Logan MCV');
    expect(save().getAttribute('aria-disabled')).toBeNull();
  });

  it('asks before it throws away what was typed', async () => {
    const user = await openEdit();
    await user.type(input('Model'), ' II');

    await user.click(screen.getByRole('button', { name: 'Renunță' }));
    let question = await screen.findByRole('alertdialog', { name: 'Pleci fără să salvezi?' });
    await user.click(within(question).getByRole('button', { name: 'Rămâi pe pagină' }));
    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(address()).toBe(EDIT);
    expect(input('Model').value).toBe('Logan MCV II');

    await user.click(screen.getByRole('link', { name: 'Mașini' }));
    question = await screen.findByRole('alertdialog');
    await user.click(within(question).getByRole('button', { name: 'Pleacă fără salvare' }));
    (await nextRequest('GET', VEHICLES)).flush(NO_VEHICLES);
    expect(address()).toBe('/vehicles');
  });

  it('leaves without a question when nothing was typed', async () => {
    const user = await openEdit();

    await user.click(screen.getByRole('link', { name: 'Înapoi la Fișa mașinii' }));

    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    expect(address()).toBe('/vehicles/vehicle-logan');
  });

  it('returns to the sheet it came from without a second copy in the history', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    (await nextRequest('GET', '/api/v1/service-records')).flush(NO_RECORDS);
    await user.click(await screen.findByRole('link', { name: 'Modifică mașina' }));
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    await screen.findByLabelText('Model');
    const back = vi.spyOn(TestBed.inject(Location), 'back');

    await user.type(input('Model'), ' II');
    await user.click(save());
    (await nextRequest('PUT', VEHICLE_URL)).flush({ ...VEHICLE, model: 'Logan MCV II' });

    (await nextRequest('GET', VEHICLE_URL)).flush({ ...VEHICLE, model: 'Logan MCV II' });
    (await nextRequest('GET', '/api/v1/service-records')).flush(pageOf([RECORD]));
    expect(await screen.findByRole('heading', { name: 'Dacia Logan MCV II' })).toBeTruthy();
    expect(address()).toBe('/vehicles/vehicle-logan');
    expect(back).toHaveBeenCalledOnce();
  });

  it('says what a second attempt will show if the first one has worked', async () => {
    const user = await openNew();
    await user.type(input('Număr de înmatriculare'), 'cj 12 stf');
    await user.type(input('Marcă'), 'Dacia');
    await user.type(input('Model'), 'Logan');
    await user.click(save());

    loseConnection(await nextRequest('POST', VEHICLES));

    expect(textOf(await screen.findByRole('alert'))).toContain(
      'Dacă vezi că ai deja o mașină cu acest număr, s-a salvat de prima dată.',
    );
  });

  it('is closed to someone who may only look', async () => {
    await openApp('/vehicles/new', { as: 'READ_ONLY' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
    expect(address()).toBe('/vehicles/new');
  });

  it('leaves without a question once the session is over', async () => {
    const user = await openEdit();
    await user.type(input('Model'), ' II');

    new BroadcastChannel('carservice.session').postMessage({ type: 'closed', reason: 'ended' });

    await waitFor(() => {
      expect(address()).toBe('/sign-in?returnUrl=%2Fvehicles%2Fvehicle-logan%2Fedit');
    });
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('lets the browser ask before the tab is closed', async () => {
    const user = await openEdit();
    expect(browserAsks()).toBe(false);

    await user.type(input('Model'), ' II');

    expect(browserAsks()).toBe(true);
  });

  it('sends nothing in the name of someone who has signed in from another tab', async () => {
    const user = await openNew();
    await user.type(input('Număr de înmatriculare'), 'cj 77 abc');
    await user.type(input('Marcă'), 'Dacia');
    await user.type(input('Model'), 'Logan');
    const restart = vi
      .spyOn(TestBed.inject(AppRestart), 'here')
      .mockImplementation(() => undefined);

    new BroadcastChannel('carservice.session').postMessage({
      type: 'renewed',
      session: sessionOf({ ...currentUser(), id: 'user-vlad' }, 'token-of-vlad'),
    });

    expect(restart).toHaveBeenCalledOnce();
    expect(browserAsks()).toBe(false);
    // On a slow network the old page can still be used until the new one arrives.
    await user.click(save());
    TestBed.inject(HttpTestingController).expectNone(VEHICLES);
  });
});
