import { HttpTestingController, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp } from '../../../testing/open-app';
import { NO_VEHICLES, pageOf, VEHICLE } from '../../../testing/records';
import { Role } from '../../core/api/models';

const VEHICLES = '/api/v1/vehicles';
const GOLF = {
  ...VEHICLE,
  id: 'vehicle-golf',
  licensePlate: 'B123KLM',
  brand: 'Volkswagen',
  model: 'Golf',
  customer: undefined,
};

describe('VehicleList', () => {
  function nextSearch(): Promise<TestRequest> {
    return nextRequest('GET', VEHICLES);
  }

  /** Opens the list and searches for something that is not there. */
  async function searchInVain(text: string, as: Role = 'OWNER') {
    const user = await openApp('/vehicles', { as });
    (await nextSearch()).flush(pageOf([VEHICLE]));
    await user.type(await screen.findByRole('searchbox'), `${text}{Enter}`);
    (await nextSearch()).flush(NO_VEHICLES);
    return user;
  }

  it('shows the vehicles in a table, newest first', async () => {
    await openApp('/vehicles', { as: 'OWNER' });
    const search = await nextSearch();
    expect(queryOf(search)).toEqual({
      sort: 'CREATED_AT',
      direction: 'DESC',
      page: '0',
      size: '20',
    });
    search.flush(pageOf([VEHICLE, GOLF]));

    const row = await screen.findByRole('row', { name: /CJ 12 STF/ });
    expect(within(row).getByText('Dacia Logan MCV')).toBeTruthy();
    expect(within(row).getByText('Ștefan Țurcanu')).toBeTruthy();
    expect(within(row).getByRole('link', { name: 'CJ 12 STF' }).getAttribute('href')).toBe(
      '/vehicles/vehicle-logan',
    );
  });

  it('shows the same vehicles as a list on a phone', async () => {
    usePhone();
    await openApp('/vehicles', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([VEHICLE]));

    expect(await screen.findByRole('link', { name: /CJ 12 STF.*Dacia Logan MCV/s })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('searches after a pause, from the first page, and keeps what was typed out of the address', async () => {
    const user = await openApp('/vehicles?page=2', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([VEHICLE, GOLF], { page: 1, totalItems: 22 }));

    await user.type(await screen.findByRole('searchbox'), 'golf ');

    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
    const search = await nextSearch();
    expect(queryOf(search)).toMatchObject({ q: 'golf', page: '0' });
    search.flush(pageOf([GOLF]));
    await waitFor(() => {
      expect(screen.queryByText('Dacia Logan MCV')).toBeNull();
    });
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('golf ');
  });

  it('never shows the answer to an older search', async () => {
    const user = await openApp('/vehicles', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([]));
    const box = await screen.findByRole('searchbox');

    await user.type(box, 'a{Enter}');
    const older = await nextSearch();
    await user.type(box, 'b{Enter}');
    await waitFor(() => {
      expect(older.cancelled).toBe(true);
    });
    (await nextSearch()).flush(pageOf([GOLF]));

    expect(await screen.findByText('Volkswagen Golf')).toBeTruthy();
  });

  it('opens an order and a page from the address, but no search', async () => {
    await openApp('/vehicles?q=dacia&sort=BRAND&direction=DESC&page=3', { as: 'OWNER' });

    expect(queryOf(await nextSearch())).toEqual({
      sort: 'BRAND',
      direction: 'DESC',
      page: '2',
      size: '20',
    });
    expect((await screen.findByRole<HTMLInputElement>('searchbox')).value).toBe('');
  });

  it('ignores an order in the address that does not exist', async () => {
    await openApp('/vehicles?sort=PRICE&direction=up&page=-4', { as: 'OWNER' });

    expect(queryOf(await nextSearch())).toMatchObject({
      sort: 'CREATED_AT',
      direction: 'DESC',
      page: '0',
    });
  });

  it('sorts by a column and turns the order around', async () => {
    const user = await openApp('/vehicles?page=2', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([VEHICLE], { page: 1, totalItems: 21 }));

    await user.click(await screen.findByRole('button', { name: 'Client' }));
    const sorted = await nextSearch();
    expect(queryOf(sorted)).toMatchObject({ sort: 'CUSTOMER_NAME', direction: 'ASC', page: '0' });
    sorted.flush(pageOf([VEHICLE]));
    const header = screen.getByRole('columnheader', { name: 'Client' });
    await waitFor(() => {
      expect(header.getAttribute('aria-sort')).toBe('ascending');
    });

    await user.click(screen.getByRole('button', { name: 'Client' }));
    expect(queryOf(await nextSearch())).toMatchObject({ sort: 'CUSTOMER_NAME', direction: 'DESC' });
  });

  it('turns the order around on a phone', async () => {
    usePhone();
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextSearch()).flush(pageOf([VEHICLE]));

    await user.click(await screen.findByRole('button', { name: 'Ordine descrescătoare' }));

    const search = await nextSearch();
    expect(queryOf(search)).toMatchObject({ sort: 'CREATED_AT', direction: 'ASC' });
    search.flush(pageOf([VEHICLE]));
    expect(await screen.findByRole('button', { name: 'Ordine crescătoare' })).toBeTruthy();
  });

  it('sorts from a menu on a phone', async () => {
    usePhone();
    const user = await openApp('/vehicles', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([VEHICLE]));

    const sorts = await screen.findByLabelText('Ordonează după');
    await user.selectOptions(sorts, screen.getByRole('option', { name: 'An' }));

    expect(queryOf(await nextSearch())).toMatchObject({ sort: 'YEAR', direction: 'DESC' });
  });

  it('turns pages and says where it is', async () => {
    const user = await openApp('/vehicles', { as: 'OWNER' });
    (await nextSearch()).flush(
      pageOf(
        Array.from({ length: 20 }, (_, index) => ({ ...VEHICLE, id: `v${index}` })),
        {
          totalItems: 143,
        },
      ),
    );

    expect(await screen.findByText('1–20 din 143 de mașini')).toBeTruthy();
    const previous = screen.getByRole('button', { name: 'Pagina anterioară' });
    expect(previous.getAttribute('aria-disabled')).toBe('true');
    await user.click(previous);
    await user.click(screen.getByRole('button', { name: 'Pagina următoare' }));

    expect(queryOf(await nextSearch())).toMatchObject({ page: '1' });
    expect(address()).toBe('/vehicles?page=2');
  });

  it('goes to the last page when the one in the address is gone', async () => {
    await openApp('/vehicles?page=9', { as: 'OWNER' });
    (await nextSearch()).flush(pageOf([], { page: 8, totalItems: 21 }));

    await waitFor(() => {
      expect(address()).toBe('/vehicles?page=2');
    });
  });

  it('invites the owner of an empty shop to add the first vehicle', async () => {
    await openApp('/vehicles', { as: 'OWNER' });
    (await nextSearch()).flush(NO_VEHICLES);

    expect(await screen.findByRole('heading', { name: 'Nicio mașină încă' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Mașină nouă' }).getAttribute('href')).toBe(
      '/vehicles/new',
    );
  });

  it('does not offer adding to someone who may only look', async () => {
    await openApp('/vehicles', { as: 'READ_ONLY' });
    (await nextSearch()).flush(NO_VEHICLES);

    expect(await screen.findByText(/pe care le adaugă colegii tăi/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Mașină nouă' })).toBeNull();
  });

  it('tells a search without a match apart from an empty shop', async () => {
    const user = await searchInVain('tesla');

    await screen.findByRole('heading', { name: 'Nicio mașină nu se potrivește' });
    expect(screen.getByText(/„tesla”/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Arată toate mașinile' }));

    (await nextSearch()).flush(pageOf([VEHICLE]));
    await screen.findByText('Dacia Logan MCV');
    expect(screen.getByRole<HTMLInputElement>('searchbox').value).toBe('');
  });

  it('does not call the shop empty while the whole list is on its way', async () => {
    const user = await searchInVain('tesla');
    await user.click(await screen.findByRole('button', { name: 'Arată toate mașinile' }));

    const all = await nextSearch();
    expect(screen.queryByRole('heading', { name: 'Nicio mașină încă' })).toBeNull();
    all.flush(pageOf([VEHICLE]));
  });

  it('does not say that nothing matches before the answer to a search', async () => {
    const user = await searchInVain('tesla');
    const box = await screen.findByRole('searchbox');
    await user.clear(box);
    await user.type(box, 'dacia{Enter}');

    const search = await nextSearch();
    expect(queryOf(search)).toMatchObject({ q: 'dacia' });
    expect(screen.queryByText(/„dacia”/)).toBeNull();
    search.flush(pageOf([VEHICLE]));
  });

  it('offers to add the car whose plate was not found', async () => {
    await searchInVain('b 123 klm', 'MECHANIC');

    const add = await screen.findByRole('link', { name: 'Adaugă B 123 KLM' });
    expect(add.getAttribute('href')).toBe('/vehicles/new?fromSearch=true');
  });

  it('explains a failure and loads again', async () => {
    const user = await openApp('/vehicles', { as: 'OWNER' });
    loseConnection(await nextSearch());

    expect((await screen.findByRole('alert')).textContent).toContain('Verifică internetul');
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextSearch()).flush(pageOf([VEHICLE]));

    expect(await screen.findByText('Dacia Logan MCV')).toBeTruthy();
    TestBed.inject(HttpTestingController).verify();
  });
});
