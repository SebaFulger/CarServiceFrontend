import { TestRequest } from '@angular/common/http/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import {
  closedElsewhere,
  currentUser,
  loseConnection,
  nextRequest,
  queryOf,
  sessionOf,
} from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { CUSTOMER, pageOf } from '../../../testing/records';
import { Customer } from '../../core/api/models';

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
