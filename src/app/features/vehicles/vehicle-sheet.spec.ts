import { screen, waitFor, within } from '@testing-library/dom';
import { loseConnection, nextRequest, queryOf, refuse } from '../../../testing/api';
import { usePhone } from '../../../testing/media';
import { address, openApp, textOf } from '../../../testing/open-app';
import { NO_RECORDS, NO_VEHICLES, pageOf, RECORD, VEHICLE } from '../../../testing/records';
import { Role, ServiceRecordItem, ServiceRecordPage } from '../../core/api/models';

const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';
const RECORDS = '/api/v1/service-records';

describe('VehicleSheet', () => {
  async function open(as: Role, records: ServiceRecordPage = pageOf([RECORD])) {
    const user = await openApp('/vehicles/vehicle-logan', { as });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    const history = await nextRequest('GET', RECORDS);
    expect(history.request.params.get('vehicleId')).toBe('vehicle-logan');
    history.flush(records);
    await screen.findByRole('heading', { name: 'Dacia Logan MCV' });
    return user;
  }

  function facts(): string[] {
    return screen
      .getAllByRole('term')
      .map((term) => `${textOf(term)}: ${textOf(term.nextElementSibling ?? term)}`);
  }

  it('shows the car, a number to call, its papers and the work done', async () => {
    // Half past midnight in Romania, and still the day before in UTC. The insurance ends today.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T22:30:00Z') });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    await open('OWNER');

    expect(facts()).toEqual([
      'Client: Ștefan Țurcanu',
      'Telefon: 0744 118 203',
      'Kilometraj: 142.380 km',
      'An: 2017',
      'Combustibil: Motorină',
      'Motor: 1.5 dCi',
      'Culoare: gri',
      'VIN: UU1KSD0A658123456',
      'Note: Prezon lipsă, roata dreapta spate.',
      'ITP: a expirat pe 21 dec. 2026',
      'RCA: până pe 22 dec. 2026',
      'Rovinietă: până pe 30 iun. 2027',
    ]);
    expect(screen.getByRole('link', { name: 'Ștefan Țurcanu' }).getAttribute('href')).toBe(
      '/customers/customer-stefan',
    );
    expect(screen.getByRole('link', { name: '0744 118 203' }).getAttribute('href')).toBe(
      'tel:0744118203',
    );
    const work = await screen.findByRole('link', { name: 'Schimb ulei și filtre' });
    expect(work.getAttribute('href')).toBe('/service-records/record-oil');
    expect(screen.getByText('18 dec. 2026')).toBeTruthy();
    expect(screen.getByText('1 lucrare')).toBeTruthy();
    await waitFor(() => {
      expect(document.title).toBe('CJ 12 STF · Dacia Logan MCV · CarService');
    });
  });

  it('is a timeline with a heading for every year, and says what is not done yet', async () => {
    const work = (id: string, serviceDate: string, rest: Partial<ServiceRecordItem>) => ({
      ...RECORD,
      id,
      serviceDate,
      description: id,
      warrantyNote: undefined,
      ...rest,
    });
    await open(
      'READ_ONLY',
      pageOf([
        work('Plăcuțe', '2026-12-18', { status: 'IN_PROGRESS' }),
        work('Ulei', '2026-03-02', { status: 'DONE', warrantyNote: '6 luni' }),
        work('Distribuție', '2024-05-06', { status: 'INVOICED' }),
      ]),
    );

    await screen.findByRole('heading', { name: '2026' });
    const parts = screen.getAllByRole('heading', { level: 3 }).map((heading) => {
      const list = heading.nextElementSibling as HTMLElement;
      return [textOf(heading), ...within(list).getAllByRole('listitem').map(textOf)];
    });
    expect(parts).toEqual([
      [
        '2026',
        expect.stringMatching(/Plăcuțe ?În lucru/),
        expect.stringMatching(/Ulei ?Garanție: 6 luni ?Vlad/),
      ],
      ['2024', expect.stringMatching(/Distribuție ?Facturată/)],
    ]);
  });

  it('leaves out what nobody knows', async () => {
    const { id, licensePlate, brand, model, createdAt, updatedAt, version } = VEHICLE;
    await openApp('/vehicles/vehicle-logan', { as: 'OWNER' });
    (await nextRequest('GET', VEHICLE_URL)).flush({
      ...{ id, licensePlate, brand, model, createdAt, updatedAt, version },
    });

    await screen.findByRole('heading', { name: 'Dacia Logan MCV' });
    expect(screen.queryAllByRole('term')).toEqual([]);
  });

  it('says so when there is no work yet', async () => {
    await open('MECHANIC', NO_RECORDS);

    expect(await screen.findByText(/Nicio lucrare încă/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Programează' }).getAttribute('href')).toBe(
      '/appointments/new?vehicleId=vehicle-logan',
    );
    expect(screen.getByRole('link', { name: 'Lucrare nouă' }).getAttribute('href')).toBe(
      '/vehicles/vehicle-logan/service-records/new',
    );
  });

  it('turns the pages of a long history and keeps the car in place', async () => {
    const user = await open('OWNER', pageOf([RECORD], { totalItems: 27 }));

    await user.click(await screen.findByRole('button', { name: 'Pagina următoare' }));

    const next = await nextRequest('GET', RECORDS);
    expect(queryOf(next)).toMatchObject({ vehicleId: 'vehicle-logan', page: '1' });
    expect(address()).toBe('/vehicles/vehicle-logan?page=2');
    next.flush(pageOf([{ ...RECORD, description: 'Prima revizie' }], { page: 1, totalItems: 27 }));
    expect(await screen.findByText('Prima revizie')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Dacia Logan MCV' })).toBeTruthy();
  });

  it('goes back a page after the only work order on the last one was deleted', async () => {
    await openApp('/vehicles/vehicle-logan?page=2', { as: 'OWNER' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    (await nextRequest('GET', RECORDS)).flush(pageOf([], { page: 1, totalItems: 20 }));

    const first = await nextRequest('GET', RECORDS);
    expect(queryOf(first)).toMatchObject({ page: '0' });
    first.flush(pageOf([RECORD], { totalItems: 20 }));
    expect(await screen.findByRole('link', { name: 'Schimb ulei și filtre' })).toBeTruthy();
    expect(address()).toBe('/vehicles/vehicle-logan');
  });

  it('keeps the car on the screen when only the history fails to load', async () => {
    const user = await openApp('/vehicles/vehicle-logan', { as: 'OWNER' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    loseConnection(await nextRequest('GET', RECORDS));

    await screen.findByRole('alert');
    expect(screen.getByRole('heading', { name: 'Dacia Logan MCV' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Încearcă din nou' }));
    (await nextRequest('GET', RECORDS)).flush(pageOf([RECORD]));

    expect(await screen.findByText('Schimb ulei și filtre')).toBeTruthy();
  });

  it.each<[Role, string[]]>([
    ['OWNER', ['Programează', 'Lucrare nouă', 'Modifică mașina', 'Șterge mașina']],
    ['MECHANIC', ['Programează', 'Lucrare nouă', 'Modifică mașina']],
    ['READ_ONLY', []],
  ])('offers a %s only what they may do', async (role, expected) => {
    await open(role);

    const offered = ['Programează', 'Lucrare nouă', 'Modifică mașina', 'Șterge mașina'].filter(
      (name) => screen.queryByRole('link', { name }) ?? screen.queryByRole('button', { name }),
    );
    expect(offered).toEqual(expected);
  });

  it('deletes the vehicle after naming what goes with it', async () => {
    const user = await open('OWNER', pageOf([RECORD], { totalItems: 21 }));

    await user.click(screen.getByRole('button', { name: 'Șterge mașina' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Ștergi mașina CJ 12 STF?' });
    expect(dialog.textContent).toContain(
      'Se șterg și istoricul ei, adică 21 de lucrări, și toate pozele și documentele.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Șterge mașina' }));

    (await nextRequest('DELETE', VEHICLE_URL)).flush(null);
    (await nextRequest('GET', '/api/v1/vehicles')).flush(NO_VEHICLES);
    await waitFor(() => {
      expect(address()).toBe('/vehicles');
    });
    await waitFor(() => {
      expect(document.querySelector('ion-toast')?.message).toBe('Mașina CJ 12 STF a fost ștearsă.');
    });
  });

  it('keeps the vehicle when the question is answered with no', async () => {
    const user = await open('OWNER');

    await user.click(screen.getByRole('button', { name: 'Șterge mașina' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Renunță' }));

    await waitFor(() => {
      expect(screen.queryByRole('alertdialog')).toBeNull();
    });
    expect(address()).toBe('/vehicles/vehicle-logan');
  });

  it('explains why the vehicle could not be deleted', async () => {
    const user = await open('OWNER');
    await user.click(screen.getByRole('button', { name: 'Șterge mașina' }));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', { name: 'Șterge mașina' }));

    refuse(await nextRequest('DELETE', VEHICLE_URL), 403, 'FORBIDDEN');

    expect((await screen.findByRole('alert')).textContent).toContain('Rolul tău nu îți permite');
    expect(screen.getByRole('heading', { name: 'Dacia Logan MCV' })).toBeTruthy();
  });

  it('puts the same actions in a menu on a phone', async () => {
    usePhone();
    const user = await open('MECHANIC');

    await user.click(screen.getByRole('button', { name: 'Mai multe acțiuni' }));
    const menu = await screen.findByRole('dialog');
    expect(within(menu).queryByRole('button', { name: 'Șterge mașina' })).toBeNull();
    await user.click(within(menu).getByRole('button', { name: 'Modifică mașina' }));

    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan/edit');
    });
  });

  it('says that a deleted vehicle is gone, without an offer to try again', async () => {
    await openApp('/vehicles/vehicle-logan', { as: 'OWNER' });
    refuse(await nextRequest('GET', VEHICLE_URL), 404, 'VEHICLE_NOT_FOUND');

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Mașina nu există sau a fost ștearsă.',
    );
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Înapoi la Mașini' })).toBeTruthy();
  });

  it('goes back to the search it was opened from', async () => {
    const user = await openApp('/vehicles?sort=YEAR', { as: 'OWNER' });
    (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([VEHICLE]));
    await user.type(await screen.findByRole('searchbox'), 'logan{Enter}');
    (await nextRequest('GET', '/api/v1/vehicles')).flush(pageOf([VEHICLE]));
    await user.click(await screen.findByText('Dacia Logan MCV'));
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    expect(address()).toBe('/vehicles/vehicle-logan');

    await user.click(screen.getByRole('link', { name: 'Înapoi la Mașini' }));

    expect(queryOf(await nextRequest('GET', '/api/v1/vehicles'))).toMatchObject({
      q: 'logan',
      sort: 'YEAR',
    });
    expect(address()).toBe('/vehicles?sort=YEAR');
  });
});
