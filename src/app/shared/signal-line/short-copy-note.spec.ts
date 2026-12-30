import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen } from '@testing-library/dom';
import { nextRequest } from '../../../testing/api';
import { openApp } from '../../../testing/open-app';
import { NO_VEHICLES, pageOf, VEHICLE } from '../../../testing/records';
import { OFFLINE_COPY } from '../../core/device/offline-copy';

const NOTE = /^Pe telefon sunt doar mașinile modificate ultima dată/;

describe('a copy that does not hold everything', () => {
  async function open(asOf: number | undefined, complete: boolean, body: object) {
    const copy = { asOf: signal(asOf), complete: signal(complete) };
    TestBed.overrideProvider(OFFLINE_COPY, { useValue: copy });
    const user = await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', '/api/v1/vehicles')).flush(body);
    return user;
  }

  async function searchInVain(asOf: number | undefined, complete: boolean) {
    const user = await open(asOf, complete, pageOf([VEHICLE]));
    await user.type(await screen.findByRole('searchbox'), 'tesla{Enter}');
    (await nextRequest('GET', '/api/v1/vehicles')).flush(NO_VEHICLES);
    await screen.findByRole('heading', { name: 'Nicio mașină nu se potrivește' });
  }

  it('says so where the list ends', async () => {
    await open(Date.now(), false, pageOf([VEHICLE]));
    expect(await screen.findByText(NOTE)).toBeTruthy();
  });

  it('says so when a search finds nothing', async () => {
    await searchInVain(Date.now(), false);
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it('does not say so before the last page', async () => {
    const page = { ...pageOf([VEHICLE]), totalItems: 40, totalPages: 2 };
    await open(Date.now(), false, page);
    await screen.findByRole('button', { name: 'Pagina următoare' });
    expect(screen.queryByText(NOTE)).toBeNull();
  });

  it.each([
    ['with a signal', undefined, false],
    ['when everything is on the phone', Date.now(), true],
  ])('says nothing %s', async (_, asOf, complete) => {
    await searchInVain(asOf, complete);
    expect(screen.queryByText(NOTE)).toBeNull();
  });
});
