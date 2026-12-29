import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { watchDownloads } from '../../../testing/downloads';
import { address, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, NO_VEHICLES, pageOf, PHOTO, RECORD, VEHICLE } from '../../../testing/records';
import { Customer, VehiclePage } from '../../core/api/models';
import { ListSearches } from '../../core/layout/list-searches';

const CUSTOMER_URL = '/api/v1/customers/customer-stefan';
const VEHICLES = '/api/v1/vehicles';
const RECORDS = '/api/v1/service-records';
const FILES = '/api/v1/attachments';
const DUSTER = { ...VEHICLE, id: 'vehicle-duster', licensePlate: 'CJ44DUS', model: 'Duster' };

describe('EraseForm', () => {
  async function open(
    vehicles: VehiclePage = NO_VEHICLES,
    customer: Customer = CUSTOMER,
  ): Promise<UserEvent> {
    const user = await openApp('/customers/customer-stefan/erase', { as: 'OWNER' });
    (await nextRequest('GET', CUSTOMER_URL)).flush(customer);
    (await nextRequest('GET', VEHICLES)).flush(vehicles);
    return user;
  }

  async function confirm(user: UserEvent, name = 'Ștefan Țurcanu'): Promise<void> {
    await user.type(await screen.findByLabelText('Scrie numele clientului'), name);
    await user.click(screen.getByRole('button', { name: 'Șterge definitiv' }));
  }

  it('says how much goes, for all vehicles together', async () => {
    await openApp('/customers/customer-stefan/erase', { as: 'OWNER' });
    (await nextRequest('GET', CUSTOMER_URL)).flush(CUSTOMER);
    const cars = await nextRequest('GET', VEHICLES);
    expect(queryOf(cars)).toMatchObject({ customerId: 'customer-stefan', page: '0' });
    cars.flush(pageOf([VEHICLE, DUSTER]));
    for (const [url, item, totals] of [
      [RECORDS, RECORD, { 'vehicle-logan': 6, 'vehicle-duster': 1 }],
      [FILES, PHOTO, { 'vehicle-logan': 20, 'vehicle-duster': 0 }],
    ] as const) {
      for (const [vehicleId, totalItems] of Object.entries(totals)) {
        const request = await vi.waitFor(() => requestFor(url, vehicleId));
        request.flush(pageOf([item], { totalItems }));
      }
    }

    await screen.findByRole('heading', { name: 'Ce se șterge' });
    const said = screen.getAllByRole('listitem').map(textOf);
    expect(said).toContain('7 lucrări: tot ce s-a lucrat la mașinile lui');
    expect(said).toContain('20 de fișiere: pozele și documentele mașinilor');
    expect(said).toContain('2 mașini');
    expect(screen.getByRole('link', { name: /CJ 44 DUS/ }).getAttribute('href')).toBe(
      '/vehicles/vehicle-duster',
    );
  });

  it('does not count one by one what a company has, and still says that it goes', async () => {
    await open(pageOf([VEHICLE], { totalItems: 45 }));

    expect(await screen.findByText('45 de mașini')).toBeTruthy();
    expect(screen.getByText('Toate lucrările, pozele și documentele acestor mașini')).toBeTruthy();
  });

  it('tries again when the numbers could not be loaded', async () => {
    const user = await openApp('/customers/customer-stefan/erase', { as: 'OWNER' });
    loseConnection(await nextRequest('GET', CUSTOMER_URL));

    await screen.findByRole('alert');
    expect(screen.queryByLabelText('Scrie numele clientului')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    expect(await nextRequest('GET', CUSTOMER_URL)).toBeTruthy();
  });

  it('erases only after the name of this customer was typed', async () => {
    const user = await open();
    await confirm(user, 'Ion Pop');

    const name = screen.getByLabelText('Scrie numele clientului');
    await waitFor(() => {
      expect(mistakeIn(name)).toBe(
        'Nu este numele de pe fișă. Verifică dacă ai deschis clientul potrivit.',
      );
    });
    await user.clear(name);
    await user.click(screen.getByRole('button', { name: 'Șterge definitiv' }));
    await waitFor(() => {
      expect(mistakeIn(name)).toBe('Completează acest câmp.');
    });

    // As someone types it who has no Romanian keyboard.
    await user.type(name, ' stefan  TURCANU');
    await user.click(screen.getByRole('button', { name: 'Șterge definitiv' }));
    expect(await nextRequest('DELETE', CUSTOMER_URL)).toBeTruthy();
  });

  it('goes back to the list, and forgets what was searched for', async () => {
    const user = await open();
    const searches = TestBed.inject(ListSearches);
    searches.customers.set('turcanu');
    await confirm(user);
    (await nextRequest('DELETE', CUSTOMER_URL)).flush(null);

    const list = await nextRequest('GET', '/api/v1/customers');
    expect(queryOf(list)).not.toHaveProperty('q');
    expect(address()).toBe('/customers');
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe(
        'Clientul a fost șters definitiv, cu tot ce ținea de el.',
      );
    });
  });

  it('keeps the name when the answer got lost, and says what a second attempt does', async () => {
    const user = await open();
    await confirm(user);
    loseConnection(await nextRequest('DELETE', CUSTOMER_URL));

    expect(textOf(await screen.findByRole('alert'))).toContain('Nu știm dacă s-a șters.');
    expect(screen.getByLabelText<HTMLInputElement>('Scrie numele clientului').value).toBe(
      'Ștefan Țurcanu',
    );
    await user.click(screen.getByRole('button', { name: 'Șterge definitiv' }));
    refuse(await nextRequest('DELETE', CUSTOMER_URL), 404, 'CUSTOMER_NOT_FOUND');
    await waitFor(() => {
      expect(textOf(screen.getByRole('alert'))).toBe('Clientul nu există sau a fost șters.');
    });
  });

  it('points to the archive, unless the customer is there already', async () => {
    await open(NO_VEHICLES, { ...CUSTOMER, archivedAt: '2026-12-20T08:00:00Z' });

    expect(await screen.findByText(/Clientul este în arhivă/)).toBeTruthy();
    expect(screen.queryByText(/Arhivează-l/)).toBeNull();
  });

  it('hands over the data as a file whose name does not say whose it is', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T10:00:00Z') });
    const saved = watchDownloads();
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Descarcă datele clientului' }));

    const data = new Blob(['{"customer":{"name":"Ștefan Țurcanu"}}'], { type: 'application/json' });
    (await nextRequest('GET', `${CUSTOMER_URL}/export`)).flush(data);

    await waitFor(() => {
      expect(saved).toEqual([{ name: 'Date client 2026-12-30.json', file: data }]);
    });
    expect(address()).toBe('/customers/customer-stefan/erase');
    expect(JSON.stringify([localStorage, sessionStorage, history.state])).not.toContain('Țurcanu');
    vi.useRealTimers();
  });
});

function requestFor(url: string, vehicleId: string) {
  const [request] = TestBed.inject(HttpTestingController).match(
    (candidate) => candidate.url === url && candidate.params.get('vehicleId') === vehicleId,
  );
  expect(request).toBeDefined();
  return request;
}
