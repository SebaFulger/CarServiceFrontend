import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import {
  bodyOf,
  closedElsewhere,
  currentUser,
  keyOf,
  loseConnection,
  nextRequest,
  refuse,
  sessionOf,
} from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { NO_RECORDS, NO_VEHICLES, pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { Role } from '../../core/api/models';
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

  async function openEdit(as: Role = 'MECHANIC') {
    const user = await openApp(EDIT, { as });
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
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    await user.type(await screen.findByRole('searchbox'), 'b 123 klm{Enter}');
    (await nextRequest('GET', VEHICLES)).flush(NO_VEHICLES);
    await user.click(await screen.findByRole('link', { name: 'Adaugă B 123 KLM' }));

    await waitFor(() => {
      expect(input('Număr de înmatriculare').value).toBe('B 123 KLM');
    });
    expect(address()).toBe('/vehicles/new?fromSearch=true');
  });

  it('shows what is there and sends the version with the changes', async () => {
    const user = await openEdit();
    expect(screen.getByRole('heading', { name: 'Modifică mașina' })).toBeTruthy();
    expect(input('Număr de înmatriculare').value).toBe('CJ 12 STF');
    expect(input(/An de fabricație/).value).toBe('2017');

    await user.clear(input(/An de fabricație/));
    await user.clear(input(/Rovinietă/));
    await user.selectOptions(input(/Combustibil/), 'GPL');
    await user.click(save());

    const update = await nextRequest('PUT', VEHICLE_URL);
    expect(bodyOf(update)).toEqual({
      licensePlate: 'CJ 12 STF',
      brand: 'Dacia',
      model: 'Logan MCV',
      vin: 'UU1KSD0A658123456',
      engine: '1.5 dCi',
      fuel: 'LPG',
      colour: 'gri',
      mileageKm: 142380,
      notes: 'Prezon lipsă, roata dreapta spate.',
      inspectionExpiresOn: '2026-12-21',
      insuranceExpiresOn: '2026-12-22',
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
    [/Kilometraj/, 'mult', 'Scrie doar cifre.'],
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
    await user.type(input(/Kilometraj/), '142 380');
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', VEHICLES))).toMatchObject({
      licensePlate: 'M-ÜX 123',
      vin: 'uu1ksd0a-6581 23456',
      mileageKm: 142380,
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

  it('sends the same car under the same key until it is saved', async () => {
    const user = await openNew();
    await user.type(input('Număr de înmatriculare'), 'cj 12 stf');
    await user.type(input('Marcă'), 'Dacia');
    await user.type(input('Model'), 'Logan');
    await user.click(save());
    const lost = await nextRequest('POST', VEHICLES);
    loseConnection(lost);
    await screen.findByRole('alert');

    await user.click(save());

    const again = await nextRequest('POST', VEHICLES);
    expect(keyOf(again)).toBe(keyOf(lost));
    again.flush(VEHICLE);
    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan');
    });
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

  it('fills in the make from the VIN, and never over what was typed', async () => {
    const user = await openNew();
    await user.type(input(/VIN/), 'uu1-ksd0a658123456');
    const check = await nextRequest('POST', `${VEHICLES}/vin-check`);
    expect(bodyOf(check)).toEqual({ vin: 'UU1KSD0A658123456' });
    check.flush({ vin: 'UU1KSD0A658123456', brand: 'Dacia' });

    await waitFor(() => {
      expect(input('Marcă').value).toBe('Dacia');
    });
    expect(screen.getByText('Marca după VIN: Dacia.')).toBeTruthy();

    await user.clear(input('Marcă'));
    await user.type(input('Marcă'), 'Renault');
    await user.clear(input(/VIN/));
    await user.type(input(/VIN/), 'WVWZZZ1KZ9W123456');
    (await nextRequest('POST', `${VEHICLES}/vin-check`)).flush({
      vin: 'WVWZZZ1KZ9W123456',
      brand: 'Volkswagen',
    });
    expect(await screen.findByText('Marca după VIN: Volkswagen.')).toBeTruthy();
    expect(input('Marcă').value).toBe('Renault');
  });

  it('leads to the car that already has this VIN before the form is sent', async () => {
    const user = await openNew();
    await user.type(input(/VIN/), 'UU1KSD0A658123456');
    (await nextRequest('POST', `${VEHICLES}/vin-check`)).flush({
      vin: 'UU1KSD0A658123456',
      vehicle: { id: 'vehicle-logan', licensePlate: 'CJ12STF', brand: 'Dacia', model: 'Logan' },
    });

    const known = await screen.findByRole('link', { name: /CJ 12 STF/ });
    expect(known.getAttribute('href')).toBe('/vehicles/vehicle-logan');
    expect(known.getAttribute('target')).toBe('_blank');
    expect(screen.getByText('Ai deja o mașină cu acest VIN.')).toBeTruthy();
  });

  it('does not ask about the VIN that the car already has, nor about half of one', async () => {
    const user = await openEdit();
    await user.type(input(/VIN/), '{Backspace}');
    await user.type(input(/VIN/), '6');
    await new Promise((paused) => setTimeout(paused, 400));

    TestBed.inject(HttpTestingController).expectNone(`${VEHICLES}/vin-check`);
  });

  it('saves without an answer about the VIN', async () => {
    const user = await openNew();
    await user.type(input('Număr de înmatriculare'), 'cj 12 stf');
    await user.type(input('Marcă'), 'Dacia');
    await user.type(input('Model'), 'Logan');
    await user.type(input(/VIN/), 'UU1KSD0A658123456');
    loseConnection(await nextRequest('POST', `${VEHICLES}/vin-check`));
    await user.click(save());

    expect(await nextRequest('POST', VEHICLES)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each(['14.238', ' '])(
    'leaves it to an owner to go from more kilometres to "%s"',
    async (mileage) => {
      const user = await openEdit('MECHANIC');
      await user.clear(input(/Kilometraj/));
      await user.type(input(/Kilometraj/), mileage);
      await user.click(save());

      await waitFor(() => {
        expect(mistakeIn(input(/Kilometraj/))).toMatch(/^Știm deja mai mulți kilometri\./);
      });
      TestBed.inject(HttpTestingController).expectNone(VEHICLE_URL);
    },
  );

  it('asks an owner why a mileage that was known is gone', async () => {
    const user = await openEdit('OWNER');
    await user.clear(input(/Kilometraj/));
    await user.click(save());
    await user.type(await screen.findByLabelText('De ce este corect așa'), 'Trecut la altă mașină');
    await user.click(save());

    const body = bodyOf(await nextRequest('PUT', VEHICLE_URL));
    expect(body).toMatchObject({ mileageOverrideReason: 'Trecut la altă mașină' });
    expect(body).not.toHaveProperty('mileageKm');
  });

  it('asks an owner why there are fewer kilometres, and only then', async () => {
    const user = await openEdit('OWNER');
    expect(screen.queryByLabelText('De ce este corect așa')).toBeNull();
    await user.clear(input(/Kilometraj/));
    await user.type(input(/Kilometraj/), '98.000');
    await user.click(save());

    const reason = await screen.findByLabelText('De ce este corect așa');
    // Work entered later for a day before it would bring back the old one.
    expect(screen.getByText(/trece kilometrajul nou la lucrarea din ziua aceea/)).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(reason);
    });
    await user.type(reason, 'Bord schimbat');
    await user.click(save());

    const update = await nextRequest('PUT', VEHICLE_URL);
    expect(bodyOf(update)).toMatchObject({
      mileageKm: 98_000,
      mileageOverrideReason: 'Bord schimbat',
    });
    refuse(update, 409, 'MILEAGE_CONFLICT', { fields: { mileageKm: 'OUT_OF_ORDER' } });
    await waitFor(() => {
      expect(mistakeIn(input(/Kilometraj/))).toBeTruthy();
    });

    await user.clear(input(/Kilometraj/));
    await user.type(input(/Kilometraj/), '150.000');
    await user.click(save());
    expect(bodyOf(await nextRequest('PUT', VEHICLE_URL))).not.toHaveProperty(
      'mileageOverrideReason',
    );
  });

  it('keeps the details behind a button on a phone, but never a mistake in them', async () => {
    usePhone();
    const user = await openNew();
    const more = screen.getByRole('button', { name: 'Kilometraj, VIN, ITP și altele' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('textbox', { name: /VIN/ })).toBeNull();

    await user.click(more);
    await user.type(await screen.findByRole('textbox', { name: /VIN/ }), 'UU1');
    await user.click(more);
    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: /VIN/ })).toBeNull();
    });
    await user.click(save());

    expect(await screen.findByRole('textbox', { name: /VIN/ })).toBeTruthy();
    expect(more.getAttribute('aria-expanded')).toBe('true');
  });

  it('is closed to someone who may only look', async () => {
    await openApp('/vehicles/new', { as: 'READ_ONLY' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
    expect(address()).toBe('/vehicles/new');
  });

  it('leaves without a question once the session is over', async () => {
    const user = await openEdit();
    await user.type(input('Model'), ' II');

    new BroadcastChannel('carservice.session').postMessage(closedElsewhere('ended'));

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
    const restart = vi.spyOn(TestBed.inject(AppRestart), 'at').mockImplementation(() => undefined);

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
