import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { nextRequest, queryOf, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { DUE, pageOf, VEHICLE } from '../../../testing/records';
import { DueItem, DueVehicle, Role } from '../../core/api/models';

const REMINDERS = '/api/v1/reminders';

describe('whom to call', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-12T08:15:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function open(
    entries: readonly DueVehicle[],
    { as = 'MECHANIC', totalItems }: { as?: Role; totalItems?: number } = {},
  ): Promise<UserEvent> {
    const user = await openApp('/due', { as });
    const request = await nextRequest('GET', REMINDERS);
    expect(queryOf(request)).toEqual({ page: '0', size: '20' });
    request.flush(pageOf(entries, { totalItems }));
    return user;
  }

  describe.each(['desktop', 'phone'])('on a %s', (device) => {
    beforeEach(() => {
      if (device === 'phone') {
        usePhone();
      }
    });

    it('says which car, what it needs, and whom to call', async () => {
      await open([DUE]);

      const plate = await screen.findByText('CJ 12 STF');
      expect(plate.closest('a')?.getAttribute('href')).toBe('/vehicles/vehicle-logan');
      expect(screen.getByText(/Dacia Logan MCV/)).toBeTruthy();
      expect(screen.getAllByRole('listitem').map(textOf)).toEqual(
        expect.arrayContaining([
          'ITP a expirat pe 5 ian. 2027',
          'Schimb ulei la 152.380 km, cam pe 20 ian. 2027',
        ]),
      );
      expect(screen.getByText('Ștefan Țurcanu')).toBeTruthy();
      expect(screen.getByRole('link', { name: '0744 118 203' }).getAttribute('href')).toBe(
        'tel:0744118203',
      );
      expect(screen.getByRole('link', { name: 'Programează CJ 12 STF' }).getAttribute('href')).toBe(
        '/appointments/new?vehicleId=vehicle-logan',
      );
    });

    it('lets others only read', async () => {
      await open([DUE], { as: 'READ_ONLY' });

      await screen.findByText('CJ 12 STF');
      expect(screen.queryByRole('link', { name: /^Programează/ })).toBeNull();
    });

    it('says so when there is no number to call', async () => {
      await open([{ ...DUE, customer: { id: 'customer-stefan', name: 'Ștefan Țurcanu' } }]);

      expect(await screen.findByText('Fără telefon')).toBeTruthy();
    });
  });

  it.each<[string, Partial<DueItem>, string, boolean]>([
    [
      'on its last day',
      { kind: 'INSURANCE', dueOn: '2027-01-12' },
      'RCA până pe 12 ian. 2027',
      false,
    ],
    [
      'a day later',
      { kind: 'INSURANCE', dueOn: '2027-01-11' },
      'RCA a expirat pe 11 ian. 2027',
      true,
    ],
    [
      'on the road',
      { kind: 'ROAD_TAX', dueOn: '2027-02-01' },
      'Rovinietă până pe 1 feb. 2027',
      false,
    ],
    [
      'work by its months',
      { kind: 'MAINTENANCE', dueOn: '2027-01-14' },
      'Frâne pe 14 ian. 2027',
      false,
    ],
    [
      'work by both',
      { kind: 'MAINTENANCE', dueOn: '2027-01-10', dueKm: 98000 },
      'Frâne la 98.000 km sau pe 10 ian. 2027',
      true,
    ],
  ])('puts it in words: %s', async (_case, item, text, isLate) => {
    const jobTemplate = { id: 'template-brakes', name: 'Frâne' };
    await open([{ ...DUE, due: [{ ...DUE.due[0], jobTemplate, ...item }] }]);

    const row = (await screen.findByText('CJ 12 STF')).closest('tr') ?? document.head;
    const line = within(row).getByRole('listitem');
    expect(textOf(line)).toBe(text);
    expect(line.querySelector('.late') !== null).toBe(isLate);
  });

  it('counts all of them and turns the pages', async () => {
    const user = await open([DUE], { totalItems: 41 });

    expect(await screen.findByText('41 de mașini')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Pagina următoare' }));
    expect(queryOf(await nextRequest('GET', REMINDERS))).toEqual({ page: '1', size: '20' });
    expect(address()).toBe('/due?page=2');
  });

  it('says so when nobody has to be called', async () => {
    await open([]);

    expect(await screen.findByRole('heading', { name: 'Nimeni de sunat' })).toBeTruthy();
  });

  it('can be tried again', async () => {
    const user = await openApp('/due', { as: 'MECHANIC' });
    refuse(await nextRequest('GET', REMINDERS), 500, 'INTERNAL_ERROR');
    await user.click(await screen.findByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', REMINDERS)).flush(pageOf([DUE]));

    expect(await screen.findByText('CJ 12 STF')).toBeTruthy();
  });

  it('is asked for again after a call, and the list stays meanwhile', async () => {
    await open([DUE]);
    await screen.findByText('CJ 12 STF');

    document.dispatchEvent(new Event('visibilitychange'));

    const again = await nextRequest('GET', REMINDERS);
    expect(screen.getByText('CJ 12 STF')).toBeTruthy();
    again.flush(pageOf([]));
    expect(await screen.findByRole('heading', { name: 'Nimeni de sunat' })).toBeTruthy();
  });

  it('is where someone returns to from a car', async () => {
    const user = await open([DUE]);
    await user.click(await screen.findByText('CJ 12 STF'));
    (await nextRequest('GET', '/api/v1/vehicles/vehicle-logan')).flush(VEHICLE);
    await user.click(await screen.findByRole('link', { name: 'Înapoi la De sunat' }));

    await waitFor(() => {
      expect(address()).toBe('/due');
    });
  });
});
