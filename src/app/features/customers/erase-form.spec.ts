import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { errorFile, watchDownloads } from '../../../testing/downloads';
import { address, drawn, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, NO_VEHICLES, pageOf, VEHICLE } from '../../../testing/records';
import { Customer, CustomerErasure, VehiclePage } from '../../core/api/models';
import { ListSearches } from '../../core/layout/list-searches';

const CUSTOMER_URL = '/api/v1/customers/customer-stefan';
const VEHICLES = '/api/v1/vehicles';
const ERASURE = `${CUSTOMER_URL}/erasure`;
const NOTHING: CustomerErasure = { vehicles: 0, serviceRecords: 0, attachments: 0 };
const PASSWORD = 'parola-ioanei';
const DUSTER = { ...VEHICLE, id: 'vehicle-duster', licensePlate: 'CJ44DUS', model: 'Duster' };

describe('EraseForm', () => {
  async function open(
    vehicles: VehiclePage = NO_VEHICLES,
    customer: Customer = CUSTOMER,
    counts: CustomerErasure = NOTHING,
  ): Promise<UserEvent> {
    const user = await openApp('/customers/customer-stefan/erase', { as: 'OWNER' });
    (await nextRequest('GET', CUSTOMER_URL)).flush(customer);
    const cars = await nextRequest('GET', VEHICLES);
    expect(queryOf(cars)).toMatchObject({ customerId: 'customer-stefan', page: '0' });
    cars.flush(vehicles);
    (await nextRequest('GET', ERASURE)).flush(counts);
    return user;
  }

  async function confirm(user: UserEvent, name = 'Ștefan Țurcanu'): Promise<void> {
    await user.type(await screen.findByLabelText('Scrie numele clientului'), name);
    await user.type(screen.getByLabelText('Parola actuală'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Șterge definitiv' }));
  }

  it('says how much goes, for all vehicles together', async () => {
    await open(pageOf([VEHICLE, DUSTER]), CUSTOMER, {
      vehicles: 2,
      serviceRecords: 7,
      attachments: 20,
    });

    await screen.findByRole('heading', { name: 'Ce se șterge' });
    const said = screen.getAllByRole('listitem').map(textOf);
    expect(said).toContain('7 lucrări: tot ce s-a lucrat la mașinile lui');
    expect(said).toContain('20 de fișiere: pozele și documentele mașinilor');
    expect(said).toContain('2 mașini');
    expect(screen.getByRole('link', { name: /CJ 44 DUS/ }).getAttribute('href')).toBe(
      '/vehicles/vehicle-duster',
    );
  });

  it('has the numbers for a company with more vehicles than fit on a page', async () => {
    await open(pageOf([VEHICLE], { totalItems: 145 }), CUSTOMER, {
      vehicles: 145,
      serviceRecords: 1240,
      attachments: 0,
    });

    expect(await screen.findByText('145 de mașini')).toBeTruthy();
    expect(screen.getByText('1.240 de lucrări: tot ce s-a lucrat la mașinile lui')).toBeTruthy();
    expect(screen.queryByText(/pozele și documentele mașinilor/)).toBeNull();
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
    expect(bodyOf(await nextRequest('POST', ERASURE))).toEqual({ currentPassword: PASSWORD });
  });

  it('asks for the password before anything is sent', async () => {
    const user = await open();
    await user.type(await screen.findByLabelText('Scrie numele clientului'), 'Ștefan Țurcanu');
    await user.click(screen.getByRole('button', { name: 'Șterge definitiv' }));

    await waitFor(() => {
      expect(mistakeIn(screen.getByLabelText('Parola actuală'))).toBe('Completează acest câmp.');
    });
  });

  it('says at the field that the password is wrong, and keeps what was typed', async () => {
    const user = await open();
    await confirm(user);
    refuse(await nextRequest('POST', ERASURE), 400, 'VALIDATION_FAILED', {
      fields: { currentPassword: 'INCORRECT_PASSWORD' },
    });

    const password = screen.getByLabelText<HTMLInputElement>('Parola actuală');
    await waitFor(() => {
      expect(mistakeIn(password)).toBe('Parola actuală nu este corectă.');
    });
    expect(document.activeElement).toBe(password);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(password.value).toBe(PASSWORD);
    expect(screen.getByLabelText<HTMLInputElement>('Scrie numele clientului').value).toBe(
      'Ștefan Țurcanu',
    );
    expect(address()).toBe('/customers/customer-stefan/erase');
  });

  it('says how long to wait after too many wrong passwords', async () => {
    const user = await open();
    await confirm(user);
    refuse(await nextRequest('POST', ERASURE), 429, 'TOO_MANY_ATTEMPTS', {
      headers: { 'Retry-After': '900' },
    });

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Prea multe încercări cu parola greșită. Încearcă din nou peste 15 minute.',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Parola actuală').value).toBe(PASSWORD);
  });

  describe('when it cannot be done now', () => {
    const MOVED = /^Nu îl poți șterge acum\. Are mașini pe care le-a primit în ultimele 30 de zile/;

    it.each([
      [
        'DAILY_LIMIT',
        /^Poți șterge definitiv cel mult 5 clienți într-o zi\. Încearcă din nou mâine\./,
      ],
      ['VEHICLES_MOVED', MOVED],
    ] as const)('says why and asks for nothing: %s', async (refusal, reason) => {
      await open(pageOf([VEHICLE]), CUSTOMER, {
        vehicles: 1,
        serviceRecords: 6,
        attachments: 0,
        refusal,
      });

      expect(await screen.findByText(reason)).toBeTruthy();
      expect(screen.queryByLabelText('Scrie numele clientului')).toBeNull();
      expect(screen.queryByLabelText('Parola actuală')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Șterge definitiv' })).toBeNull();
      // The way to the owner of the vehicle, and what can be done in any case.
      expect(screen.getByRole('link', { name: /CJ 12 STF/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Descarcă datele clientului' })).toBeTruthy();
    });

    it('finds out after a refusal, and lets the person leave without a question', async () => {
      const user = await open();
      await confirm(user);
      refuse(await nextRequest('POST', ERASURE), 429, 'RATE_LIMITED', {
        headers: { 'Retry-After': '2500000' },
      });
      (await nextRequest('GET', ERASURE)).flush({ ...NOTHING, refusal: 'VEHICLES_MOVED' });

      expect(await screen.findByText(MOVED)).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByLabelText('Parola actuală')).toBeNull();
      await waitFor(() => {
        expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
      });
      await user.click(screen.getByRole('link', { name: 'Mergi la fișa clientului' }));
      expect(await nextRequest('GET', CUSTOMER_URL)).toBeTruthy();
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });

    describe('and the person leaves while it is being refused', () => {
      async function leave() {
        const user = await open();
        await confirm(user);
        const erasing = await nextRequest('POST', ERASURE);
        await user.click(screen.getByRole('link', { name: 'Mergi la fișa clientului' }));
        const question = await screen.findByRole('alertdialog');
        const refuseNow = async () => {
          refuse(erasing, 429, 'RATE_LIMITED', { headers: { 'Retry-After': '900' } });
          (await nextRequest('GET', ERASURE)).flush({ ...NOTHING, refusal: 'DAILY_LIMIT' });
        };
        return { user, question, refuseNow };
      }

      it('tells them on the next page that it did not work', async () => {
        const { user, question, refuseNow } = await leave();
        await user.click(within(question).getByRole('button', { name: 'Pleacă' }));
        await waitFor(() => {
          expect(address()).toBe('/customers/customer-stefan');
        });
        await refuseNow();

        await waitFor(() => {
          expect(document.querySelector('ion-toast')?.message).toBe(
            'Salvarea de adineauri nu a reușit. Deschide din nou pagina și verifică ce s-a păstrat.',
          );
        });
      });

      it('keeps them here if they have not answered yet, and shows why', async () => {
        const { refuseNow } = await leave();
        await refuseNow();

        expect(await screen.findByText(/^Poți șterge definitiv cel mult 5 clienți/)).toBeTruthy();
        await drawn();
        expect(address()).toBe('/customers/customer-stefan/erase');
        expect(screen.queryByRole('alert')).toBeNull();
      });
    });

    it('was only too many requests if there is no reason, and keeps what was typed', async () => {
      const user = await open();
      await confirm(user);
      refuse(await nextRequest('POST', ERASURE), 429, 'RATE_LIMITED', {
        headers: { 'Retry-After': '1' },
      });
      (await nextRequest('GET', ERASURE)).flush(NOTHING);

      expect(textOf(await screen.findByRole('alert'))).toMatch(
        /^Prea multe cereri într-un timp scurt\. Încearcă din nou peste/,
      );
      expect(screen.getByLabelText<HTMLInputElement>('Parola actuală').value).toBe(PASSWORD);
    });

    it('keeps what was typed when the reason cannot be loaded', async () => {
      const user = await open();
      await confirm(user);
      refuse(await nextRequest('POST', ERASURE), 429, 'RATE_LIMITED', {
        headers: { 'Retry-After': '2500000' },
      });
      loseConnection(await nextRequest('GET', ERASURE));

      expect(textOf(await screen.findByRole('alert'))).toContain('Încearcă din nou.');
      expect(screen.getByLabelText<HTMLInputElement>('Scrie numele clientului').value).toBe(
        'Ștefan Țurcanu',
      );
      expect(screen.getByLabelText<HTMLInputElement>('Parola actuală').value).toBe(PASSWORD);
    });
  });

  it('writes the password down nowhere', async () => {
    const user = await open();
    await confirm(user);
    (await nextRequest('POST', ERASURE)).flush(null);
    await nextRequest('GET', '/api/v1/customers');

    const kept = JSON.stringify([
      Object.entries(localStorage),
      Object.entries(sessionStorage),
      history.state,
    ]);
    expect(kept + document.cookie + address() + document.body.innerHTML).not.toContain(PASSWORD);
  });

  it('goes back to the list, and forgets what was searched for', async () => {
    const user = await open();
    const searches = TestBed.inject(ListSearches);
    searches.customers.set('turcanu');
    await confirm(user);
    (await nextRequest('POST', ERASURE)).flush(null);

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
    loseConnection(await nextRequest('POST', ERASURE));

    expect(textOf(await screen.findByRole('alert'))).toContain('Nu știm dacă s-a șters.');
    expect(screen.getByLabelText<HTMLInputElement>('Scrie numele clientului').value).toBe(
      'Ștefan Țurcanu',
    );
    await user.click(screen.getByRole('button', { name: 'Șterge definitiv' }));
    refuse(await nextRequest('POST', ERASURE), 404, 'CUSTOMER_NOT_FOUND');
    await waitFor(() => {
      expect(textOf(screen.getByRole('alert'))).toBe('Clientul nu există sau a fost șters.');
    });
  });

  it('points to the archive, unless the customer is there already', async () => {
    await open(NO_VEHICLES, { ...CUSTOMER, archivedAt: '2026-12-20T08:00:00Z' });

    expect(await screen.findByText(/Clientul este în arhivă/)).toBeTruthy();
    expect(screen.queryByText(/Arhivează-l/)).toBeNull();
  });

  it('says where to get the data of a customer who has too much for one file', async () => {
    const user = await open();
    await user.click(await screen.findByRole('button', { name: 'Descarcă datele clientului' }));
    (await nextRequest('GET', `${CUSTOMER_URL}/export`)).flush(errorFile(400, 'EXPORT_TOO_LARGE'), {
      status: 400,
      statusText: 'Bad Request',
    });

    expect(textOf(await screen.findByRole('alert'))).toBe(
      'Sunt prea multe date pentru un singur fișier. Descarcă lucrările pe perioade, ' +
        'din „Descarcă datele”.',
    );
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
