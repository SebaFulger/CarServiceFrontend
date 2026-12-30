import { HttpTestingController } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, nextRequest, queryOf } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { drawn, openApp } from '../../../testing/open-app';
import { NO_VEHICLES, pageOf, VEHICLE } from '../../../testing/records';
import { PLATE_READER, Reading } from '../../core/device/plate-reader';

const VEHICLES = '/api/v1/vehicles';
const VIN = 'WDD2050031R123456';

describe('Scannable', () => {
  const read = vi.fn<(what: string) => Promise<Reading>>();
  let user: UserEvent;

  async function openPhone(address: string): Promise<void> {
    usePhone();
    read.mockReset();
    TestBed.overrideProvider(PLATE_READER, { useValue: { read } });
    user = await openApp(address, { as: 'MECHANIC' });
  }

  async function openList(): Promise<HTMLInputElement> {
    await openPhone('/vehicles');
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    return screen.findByRole<HTMLInputElement>('searchbox');
  }

  async function scan(result: Reading, button = 'Scanează numărul de înmatriculare') {
    read.mockResolvedValue(result);
    await user.click(await screen.findByRole('button', { name: button }));
  }

  function noSearch(): void {
    TestBed.inject(HttpTestingController).expectNone(VEHICLES);
  }

  it('shows the plate in the search before it is looked for', async () => {
    const box = await openList();

    await scan({ outcome: 'found', candidates: ['CJ12STF'] });

    await waitFor(() => {
      expect(box.value).toBe('CJ 12 STF');
    });
    noSearch();
    expect(screen.getByText('Am citit CJ 12 STF. Verifică dacă este corect.')).toBeTruthy();
    expect(queryOf(await nextRequest('GET', VEHICLES))).toMatchObject({ q: 'CJ 12 STF' });
  });

  it('lets the person choose when it could be several, and looks for none before that', async () => {
    const box = await openList();

    await scan({ outcome: 'found', candidates: ['CJ12STF', 'CJ12SIF'] });

    expect(await screen.findByText('Care este cel corect?')).toBeTruthy();
    expect(box.value).toBe('');
    await user.click(screen.getByRole('button', { name: 'CJ 12 SIF' }));
    await waitFor(() => {
      expect(box.value).toBe('CJ 12 SIF');
    });
    expect(screen.queryByRole('button', { name: 'CJ 12 STF' })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Scanează numărul de înmatriculare' }),
    );
    expect(queryOf(await nextRequest('GET', VEHICLES))).toMatchObject({ q: 'CJ 12 SIF' });
  });

  it('leaves the field alone when none of them is right', async () => {
    const box = await openList();
    await user.type(box, 'cj');
    (await nextRequest('GET', VEHICLES)).flush(NO_VEHICLES);
    await scan({ outcome: 'found', candidates: ['CJ12STF', 'CJ12SIF'] });

    await user.click(await screen.findByRole('button', { name: 'Niciunul' }));

    await waitFor(() => {
      expect(screen.queryByText('Care este cel corect?')).toBeNull();
    });
    expect(box.value).toBe('cj');
    noSearch();
  });

  it.each<[Reading['outcome'], RegExp]>([
    ['nothing', /^Nu am putut citi numărul\. Apropie-te/],
    ['refused', /^Aplicația nu are voie să folosească camera/],
  ])('says what to do after "%s", and typing goes on working', async (outcome, text) => {
    const box = await openList();
    await scan({ outcome } as Reading);
    expect(await screen.findByText(text)).toBeTruthy();

    await user.type(box, 'cj12');

    await waitFor(() => {
      expect(screen.queryByText(text)).toBeNull();
    });
    expect(queryOf(await nextRequest('GET', VEHICLES))).toMatchObject({ q: 'cj12' });
  });

  it('says nothing to someone who has closed the camera', async () => {
    await openList();
    await scan({ outcome: 'cancelled' });
    await drawn();

    expect(screen.getAllByRole('status').map(({ textContent }) => textContent)).toContain('');
    expect(screen.queryByText(/citit|citi|camera/)).toBeNull();
  });

  it('opens the camera once, and gets over a reader that breaks', async () => {
    await openList();
    const handled = vi
      .spyOn(TestBed.inject(ErrorHandler), 'handleError')
      .mockReturnValue(undefined);
    let fail: (reason: Error) => void = () => undefined;
    read.mockReturnValue(new Promise((_resolve, reject) => (fail = reject)));
    await user.click(screen.getByRole('button', { name: 'Scanează numărul de înmatriculare' }));
    await user.click(await screen.findByRole('button', { name: 'Se citește…' }));
    expect(read).toHaveBeenCalledExactlyOnceWith('plate');

    fail(new Error('No model'));

    expect(await screen.findByText(/^Nu am putut citi numărul/)).toBeTruthy();
    expect(handled).toHaveBeenCalledOnce();
  });

  it('stands next to the search over everything', async () => {
    await openPhone('/search');
    await scan({ outcome: 'found', candidates: ['CJ12STF'] });

    expect(queryOf(await nextRequest('GET', '/api/v1/search'))).toMatchObject({ q: 'CJ 12 STF' });
    expect(screen.getByRole<HTMLInputElement>('combobox').value).toBe('CJ 12 STF');
  });

  it('fills in the plate and the VIN of a new car, and saves neither by itself', async () => {
    await openPhone('/vehicles/new');
    await scan({ outcome: 'found', candidates: ['CJ12STF'] });
    await user.click(screen.getByRole('button', { name: 'Kilometraj, VIN, ITP și altele' }));
    await scan({ outcome: 'found', candidates: [VIN] }, 'Scanează VIN-ul');

    const check = await nextRequest('POST', `${VEHICLES}/vin-check`);
    expect(bodyOf(check)).toEqual({ vin: VIN });
    check.flush({ brand: 'Mercedes-Benz' });
    expect(read.mock.calls).toEqual([['plate'], ['vin']]);
    const [plate, vin] = ['Număr de înmatriculare', /^VIN/].map((label) =>
      screen.getByLabelText<HTMLInputElement>(label),
    );
    expect([plate.value, vin.value]).toEqual(['CJ 12 STF', VIN]);
    noSearch();
  });

  it('does not exist in a browser', async () => {
    await openApp('/vehicles', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLES)).flush(pageOf([VEHICLE]));
    await screen.findByRole('searchbox');

    expect(screen.queryByRole('button', { name: /Scanează/ })).toBeNull();
  });
});
