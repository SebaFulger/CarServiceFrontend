import { TestRequest } from '@angular/common/http/testing';
import { ErrorHandler, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Route } from '@angular/router';
import { screen, waitFor, within } from '@testing-library/dom';
import { EMPTY, Subject } from 'rxjs';
import {
  closedElsewhere,
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  sessionOf,
} from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, drawn, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, pageOf } from '../../../testing/records';
import { routes } from '../../app.routes';
import { Customer } from '../../core/api/models';
import { AppRestart } from '../../core/layout/app-restart';
import { PreloadWhenSignedIn } from '../../core/layout/preload-when-signed-in';
import { CustomerSheet } from './customer-sheet';

const CUSTOMERS = '/api/v1/customers';
const NOBODY = pageOf<Customer>([]);
const COMPANY: Customer = {
  ...CUSTOMER,
  id: 'customer-firm',
  name: 'Transilvania Livrări SRL',
  phone: undefined,
  email: 'flota@livrari.test',
  vehicleCount: 1,
};

describe('CustomerList', () => {
  function nextSearch(): Promise<TestRequest> {
    return nextRequest('GET', CUSTOMERS);
  }

  it('shows the customers in a table, by name', async () => {
    await openApp('/customers', { as: 'READ_ONLY' });
    const search = await nextSearch();
    expect(queryOf(search)).toEqual({
      sort: 'NAME',
      direction: 'ASC',
      archived: 'false',
      page: '0',
      size: '20',
    });
    search.flush(pageOf([CUSTOMER, COMPANY]));

    const [, row] = await screen.findAllByRole('row');
    expect(within(row).getAllByRole('cell').map(textOf)).toEqual([
      'Ștefan Țurcanu',
      '0744 118 203',
      'stefan.turcanu@posta.test',
      '2',
      '1 dec. 2026',
    ]);
    expect(within(row).getByRole('link').getAttribute('href')).toBe('/customers/customer-stefan');
    expect(screen.queryByRole('link', { name: 'Client nou' })).toBeNull();
  });

  it('shows them as a list on a phone, with whatever reaches them', async () => {
    usePhone();
    await openApp('/customers', { as: 'MECHANIC' });
    (await nextSearch()).flush(pageOf([CUSTOMER, COMPANY]));

    expect(
      await screen.findByRole('link', { name: /Ștefan Țurcanu.*0744 118 203.*2 mașini/s }),
    ).toBeTruthy();
    expect(screen.getByRole('link', { name: /SRL.*flota@livrari\.test.*1 mașină/s })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Client nou' })).toBeTruthy();
  });

  describe('while the script of the next page is on its way', () => {
    /** Opens the second page, types and taps a row before the search has started. */
    async function tapRightAfterTyping() {
      vi.spyOn(PreloadWhenSignedIn.prototype, 'preload').mockReturnValue(EMPTY);
      const sheet = routes
        .flatMap(({ children = [] }) => children)
        .find(({ path }) => path === 'customers/:id') as Required<Route>;
      const script = new Subject<Type<unknown>>();
      vi.spyOn(sheet, 'loadComponent').mockReturnValue(script);
      const user = await openApp('/customers?page=2', { as: 'OWNER' });
      (await nextSearch()).flush(pageOf([CUSTOMER], { page: 1, totalItems: 21 }));
      const row = await screen.findByRole('link', { name: 'Ștefan Țurcanu' });
      await user.type(screen.getByRole('searchbox'), 'stefan');
      await user.click(row);
      // The search starts nevertheless, and has nothing on the second page.
      const search = await nextSearch();
      expect(queryOf(search)).toMatchObject({ q: 'stefan' });
      search.flush(pageOf<Customer>([], { page: 1, totalItems: 1 }));
      await drawn();
      return script;
    }

    it('lets nothing of a search hold back whoever has tapped a row', async () => {
      const script = await tapRightAfterTyping();
      script.next(CustomerSheet);
      script.complete();

      expect(await nextRequest('GET', '/api/v1/customers/customer-stefan')).toBeTruthy();
      expect(address()).toBe('/customers/customer-stefan');
    });

    it('still starts the app again in Safari if that script cannot be fetched', async () => {
      const script = await tapRightAfterTyping();
      vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();
      const restart = vi.spyOn(TestBed.inject(AppRestart), 'at').mockReturnValue();
      vi.useFakeTimers({ shouldAdvanceTime: true });
      script.error(new TypeError('Importing a module script failed.'));
      // The list makes up for the search now, which is nobody moving on.
      await nextSearch();
      await vi.advanceTimersByTimeAsync(2_500);
      vi.useRealTimers();

      expect(restart).toHaveBeenCalledExactlyOnceWith('/customers/customer-stefan');
    });

    it('shows the search from its first page after all if that page does not open', async () => {
      const script = await tapRightAfterTyping();
      vi.spyOn(TestBed.inject(ErrorHandler), 'handleError').mockReturnValue();
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      script.error(new TypeError('Failed to fetch'));

      expect(queryOf(await nextSearch())).toMatchObject({ q: 'stefan', page: '0' });
      expect(address()).toBe('/customers');
    });
  });

  it('keeps what was searched for out of the address, but not out of mind', async () => {
    const user = await openApp('/customers?page=2', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([CUSTOMER], { page: 1, totalItems: 21 }));

    await user.type(await screen.findByRole('searchbox'), '0744 118{Enter}');
    await waitFor(() => {
      expect(address()).toBe('/customers');
    });
    const search = await nextSearch();
    expect(queryOf(search)).toMatchObject({ q: '0744 118', page: '0' });
    search.flush(pageOf([CUSTOMER]));
    await user.click(await screen.findByRole('link', { name: 'Ștefan Țurcanu' }));
    (await nextRequest('GET', `${CUSTOMERS}/customer-stefan`)).flush(CUSTOMER);
    await user.click(await screen.findByRole('link', { name: 'Înapoi la Clienți' }));

    expect(queryOf(await nextSearch())).toMatchObject({ q: '0744 118' });
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('0744 118');
    expect(address()).toBe('/customers');
  });

  it('forgets the search when the session ends', async () => {
    const user = await openApp('/customers', { as: 'OWNER' });
    (await nextSearch()).flush(NOBODY);
    await user.type(await screen.findByRole('searchbox'), 'turcanu{Enter}');
    (await nextSearch()).flush(NOBODY);

    new BroadcastChannel('carservice.session').postMessage(closedElsewhere('ended'));
    await user.type(await screen.findByLabelText('Email'), 'vlad@alt-atelier.test');
    await user.type(screen.getByLabelText('Parolă'), 'parola{Enter}');
    (await nextRequest('POST', '/api/v1/auth/login')).flush(sessionOf(currentUser()));

    expect(queryOf(await nextSearch())).not.toHaveProperty('q');
    expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('');
  });

  it('shows the archive, which is part of the address', async () => {
    const user = await openApp('/customers', { as: 'OWNER' });
    (await nextSearch()).flush(NOBODY);
    expect(await screen.findByText('Niciun client încă')).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'Arhivați' }));
    const archive = await nextSearch();
    expect(queryOf(archive)).toMatchObject({ archived: 'true' });
    archive.flush(NOBODY);

    expect(await screen.findByText('Niciun client arhivat')).toBeTruthy();
    expect(address()).toBe('/customers?archived=true');
  });

  it('says that nobody matches, and shows everyone again', async () => {
    const user = await openApp('/customers', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([CUSTOMER]));
    await user.type(await screen.findByRole('searchbox'), 'popa{Enter}');
    (await nextSearch()).flush(NOBODY);

    expect(await screen.findByText(/Nu am găsit nimic pentru „popa”/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Arată toți clienții' }));

    expect(queryOf(await nextSearch())).not.toHaveProperty('q');
  });

  it('says what went wrong and tries again', async () => {
    const user = await openApp('/customers', { as: 'OWNER' });
    loseConnection(await nextSearch());

    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextSearch()).flush(pageOf([CUSTOMER]));

    expect(await screen.findByRole('link', { name: 'Ștefan Țurcanu' })).toBeTruthy();
  });
});
