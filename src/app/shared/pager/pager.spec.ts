import { Location } from '@angular/common';
import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { nextRequest, queryOf } from '../../../testing/api';
import { address, openApp } from '../../../testing/open-app';
import { pageOf, RECORD, VEHICLE } from '../../../testing/records';

const VEHICLES = '/api/v1/vehicles';
const RECORDS = '/api/v1/service-records';

describe('Pager', () => {
  it.each([
    ['/vehicles?q=dacia', VEHICLES],
    ['/service-records?q=ulei', RECORDS],
    ['/team?sort=CREATED_AT', '/api/v1/users'],
    ['/vehicles/vehicle-logan?x=1', RECORDS],
  ])('leads from a page of %s that is gone to the last one', async (list, url) => {
    await openApp(`${list}&page=5`, { as: 'OWNER' });
    const steps = history.length;
    (await nextRequest('GET', url)).flush(pageOf([], { page: 4, totalItems: 41 }));

    expect(queryOf(await nextRequest('GET', url))).toMatchObject({ page: '2' });
    expect(address()).toBe(`${list}&page=3`);
    // "Back" would otherwise lead to the page that is gone, and from there here again.
    expect(history.length).toBe(steps);
  });

  it('asks for no page beyond the last one that the API accepts', async () => {
    await openApp('/vehicles?page=99999999999', { as: 'READ_ONLY' });

    expect(queryOf(await nextRequest('GET', VEHICLES))).toMatchObject({ page: '10000' });
  });

  it('turns one page on a double tap', async () => {
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE], { totalItems: 100 }));

    await user.dblClick(await screen.findByRole('button', { name: 'Pagina următoare' }));

    const next = await nextRequest('GET', VEHICLES);
    expect(queryOf(next)).toMatchObject({ page: '1' });
    next.flush(pageOf([VEHICLE], { page: 1, totalItems: 100 }));
    await screen.findByText('21–21 din 100 de mașini');
    TestBed.inject(HttpTestingController).verify();
  });

  it('goes back through the pages of a search and then to before it', async () => {
    const user = await openApp('/service-records', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORDS)).flush(pageOf([RECORD]));
    await user.click(await screen.findByRole('link', { name: 'Mașini' }));
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    const box = await screen.findByRole<HTMLInputElement>('searchbox');
    await user.type(box, 'dacia{Enter}');
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE], { totalItems: 60 }));
    await user.click(await screen.findByRole('button', { name: 'Pagina următoare' }));
    expect(queryOf(await nextRequest('GET', VEHICLES))).toMatchObject({ q: 'dacia', page: '1' });

    TestBed.inject(Location).back();
    expect(queryOf(await nextRequest('GET', VEHICLES))).toMatchObject({ q: 'dacia', page: '0' });
    expect(address()).toBe('/vehicles?q=dacia');
    expect(box.value).toBe('dacia');

    TestBed.inject(Location).back();
    await waitFor(() => {
      expect(address()).toBe('/service-records');
    });
  });
});
