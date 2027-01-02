import { HttpTestingController } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { loseConnection, nextRequest } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { drawn, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, NO_RECORDS, pageOf, VEHICLE } from '../../../testing/records';
import { OFFLINE_COPY } from '../../core/device/offline-copy';

const VEHICLES = '/api/v1/vehicles';
const VEHICLE_URL = `${VEHICLES}/vehicle-logan`;
/** Five past two in Romania. */
const LAST_ANSWER = Date.parse('2026-12-21T12:05:00Z');

describe('a phone without a signal', () => {
  const asOf = signal<number | undefined>(undefined);

  beforeEach(() => {
    usePhone();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T14:00:00Z') });
    asOf.set(LAST_ANSWER);
    TestBed.overrideProvider(OFFLINE_COPY, { useValue: { asOf } });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('says from when the data is, for as long as there is no signal', async () => {
    await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));

    expect(await screen.findByText('Fără semnal. Date de la 14:05.')).toBeTruthy();
    asOf.set(undefined);
    await waitFor(() => {
      expect(screen.queryByText(/^Fără semnal/)).toBeNull();
    });
  });

  it('names the day when it was not today', async () => {
    vi.setSystemTime(new Date('2026-12-23T08:00:00Z'));
    await openApp('/vehicles', { as: 'MECHANIC' });

    expect(await screen.findByText('Fără semnal. Date din 21 dec. 2026, 14:05.')).toBeTruthy();
  });

  it('says what does work when a page needs the server', async () => {
    await openApp('/customers/customer-stefan', { as: 'MECHANIC' });
    loseConnection(await nextRequest('GET', '/api/v1/customers/customer-stefan'));

    expect(
      await screen.findByText(
        'Pentru asta ai nevoie de semnal. Fără el merg mașinile, lucrările, căutarea și programările de azi și din următoarele trei zile.',
      ),
    ).toBeTruthy();
  });

  it('brings a page up to date when the signal returns, without emptying it meanwhile', async () => {
    await openApp('/vehicles/vehicle-logan', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    (await nextRequest('GET', '/api/v1/service-records')).flush(NO_RECORDS);
    await screen.findByText('Dacia Logan MCV');

    asOf.set(undefined);

    const again = await nextRequest('GET', VEHICLE_URL);
    await drawn();
    expect(screen.getByText('Dacia Logan MCV')).toBeTruthy();
    again.flush({ ...VEHICLE, model: 'Logan Stepway' });
    expect(await screen.findByText('Dacia Logan Stepway')).toBeTruthy();
  });

  it('leaves alone what someone is typing when the signal returns', async () => {
    const user = await openApp('/customers/customer-stefan/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/customers/customer-stefan')).flush(CUSTOMER);
    const notes = await screen.findByLabelText<HTMLTextAreaElement>(/Note/);
    await user.type(notes, ' Vine cu trailer');

    asOf.set(undefined);
    await drawn();

    TestBed.inject(HttpTestingController).expectNone('/api/v1/customers/customer-stefan');
    expect(notes.value).toBe('Sună după ora 16. Vine cu trailer');
  });
});

it('is no business of a browser', async () => {
  await openApp('/customers/customer-stefan', { as: 'MECHANIC' });
  loseConnection(await nextRequest('GET', '/api/v1/customers/customer-stefan'));

  const [notice] = await screen.findAllByText(/^Nu ajungem la server/);
  expect(textOf(notice)).toBe('Nu ajungem la server. Verifică internetul și încearcă din nou.');
  expect(screen.queryByText(/^Fără semnal/)).toBeNull();
});
