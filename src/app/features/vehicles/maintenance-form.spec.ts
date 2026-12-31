import { fireEvent, screen, waitFor } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, nextRequest, refuse } from '../../../testing/api';
import { address, drawn, mistakeIn, openApp, textOf } from '../../../testing/open-app';
import { OIL_DUE, pageOf, TEMPLATE, VEHICLE } from '../../../testing/records';
import { JobTemplate, Maintenance } from '../../core/api/models';

const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';
const PLAN = `${VEHICLE_URL}/maintenance`;
const PAGE = '/vehicles/vehicle-logan/maintenance';

const PADS: JobTemplate = { ...TEMPLATE, id: 'template-pads', name: 'Plăcuțe', maintenance: {} };
const BELT: JobTemplate = {
  ...TEMPLATE,
  id: 'template-belt',
  name: 'Distribuție',
  maintenance: { intervalKm: 60000 },
};
/** Another shop has done it, and this car has an interval of its own. */
const ELSEWHERE: Maintenance = {
  ...OIL_DUE,
  ownInterval: true,
  intervalKm: 7500,
  intervalMonths: undefined,
  lastDoneOn: '2026-06-01',
  lastDoneKm: 131000,
  lastServiceRecordId: undefined,
};

describe('the maintenance of a car', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T10:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const input = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);

  async function answer(items: readonly Maintenance[], templates = [TEMPLATE, BELT, PADS]) {
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    (await nextRequest('GET', PLAN)).flush({ items });
    (await nextRequest('GET', '/api/v1/job-templates')).flush(pageOf(templates));
  }

  async function open(
    page: string,
    items: readonly Maintenance[],
    templates?: JobTemplate[],
  ): Promise<UserEvent> {
    const user = await openApp(`${PAGE}/${page}`, { as: 'MECHANIC' });
    await answer(items, templates);
    await screen.findByText('CJ 12 STF');
    return user;
  }

  function pickDay(day: string): void {
    fireEvent.input(input('Făcută ultima dată pe'), { target: { value: day } });
    fireEvent.blur(input('Făcută ultima dată pe'));
  }

  async function save(user: UserEvent): Promise<void> {
    await user.click(screen.getByRole('button', { name: 'Salvează' }));
  }

  it('gives a car its own interval, and sends along what another shop has done', async () => {
    const user = await open('template-oil/interval', [ELSEWHERE]);
    expect(screen.getByText('Ultima dată pe 1 iun. 2026, la 131.000 km.')).toBeTruthy();
    expect(input(/Kilometri/).value).toBe('7.500');
    expect(screen.queryByLabelText('Făcută ultima dată pe')).toBeNull();

    await user.type(input(/Luni/), '6');
    await save(user);
    const change = await nextRequest('PUT', `${PLAN}/template-oil`);
    expect(bodyOf(change)).toEqual({
      intervalKm: 7500,
      intervalMonths: 6,
      doneOn: '2026-06-01',
      doneKm: 131000,
      version: 2,
    });
    change.flush(ELSEWHERE);

    await waitFor(() => {
      expect(address()).toBe('/vehicles/vehicle-logan');
      expect(document.querySelector('ion-toast')?.message).toBe(
        '„Schimb ulei” a fost salvată pentru CJ 12 STF.',
      );
    });
  });

  it('goes back to the interval of the usual job when the fields are empty', async () => {
    const user = await open('template-oil/interval', [{ ...ELSEWHERE, lastServiceRecordId: 'x' }]);
    expect(screen.getByText(/Fără nimic scris, se reface la 10\.000 km sau 12 luni/)).toBeTruthy();
    await user.clear(input(/Kilometri/));
    await save(user);

    // The last time was a job of this shop, and the server knows that.
    expect(bodyOf(await nextRequest('PUT', `${PLAN}/template-oil`))).toEqual({ version: 2 });
  });

  it('says where to write it if the usual job has no interval either', async () => {
    const user = await open(
      'template-oil/interval',
      [ELSEWHERE],
      [{ ...TEMPLATE, maintenance: {} }],
    );
    await user.clear(input(/Kilometri/));
    await save(user);
    refuse(await nextRequest('PUT', `${PLAN}/template-oil`), 400, 'VALIDATION_FAILED', {
      fields: { intervalKm: 'REQUIRED' },
    });

    await waitFor(() => {
      expect(mistakeIn(input(/Kilometri/))).toBe(
        'Scrie la câți kilometri sau la câte luni se reface.',
      );
    });
  });

  it('notes what another shop has done, and keeps the interval of the car', async () => {
    const user = await open('template-oil/done', [ELSEWHERE]);
    expect(screen.queryByLabelText(/Luni/)).toBeNull();
    pickDay('2026-12-23');
    expect(await screen.findByText('Data nu poate fi în viitor.')).toBeTruthy();
    pickDay('2026-12-20');
    // This car goes by kilometres alone.
    await save(user);
    await waitFor(() => {
      expect(mistakeIn(input(/Kilometraj atunci/))).toBe(
        'Scrie kilometrajul. Se reface doar după kilometri.',
      );
    });
    await user.type(input(/Kilometraj atunci/), '142000');
    await save(user);

    expect(bodyOf(await nextRequest('PUT', `${PLAN}/template-oil`))).toEqual({
      intervalKm: 7500,
      doneOn: '2026-12-20',
      doneKm: 142000,
      version: 2,
    });
  });

  it('needs no kilometres where the months count', async () => {
    const user = await open('template-oil/done', [OIL_DUE]);
    pickDay('2026-12-20');
    await save(user);

    expect(bodyOf(await nextRequest('PUT', `${PLAN}/template-oil`))).toEqual({
      doneOn: '2026-12-20',
      version: 2,
    });
  });

  it('adds what comes back and is not there yet', async () => {
    const user = await open('new', [OIL_DUE]);
    expect(screen.getAllByRole('option').map(textOf)).toEqual(['Alege lucrarea', 'Distribuție']);
    await save(user);
    await waitFor(() => {
      expect(mistakeIn(input('Lucrarea'))).toBe('Alege lucrarea din listă.');
    });

    await user.selectOptions(input('Lucrarea'), 'Distribuție');
    pickDay('2022-05-04');
    await user.type(input(/Kilometraj atunci/), '98000');
    await user.type(input(/Kilometri/), '120000');
    await save(user);

    expect(bodyOf(await nextRequest('PUT', `${PLAN}/template-belt`))).toEqual({
      intervalKm: 120000,
      doneOn: '2022-05-04',
      doneKm: 98000,
    });
  });

  it('says so when there is nothing to add', async () => {
    await open('new', [OIL_DUE], [TEMPLATE, PADS]);

    expect(screen.getByRole('heading', { name: 'Nimic de adăugat' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Salvează' })).toBeNull();
  });

  it('keeps what was typed when a colleague was faster, until it is loaded again', async () => {
    const user = await open('template-oil/interval', [ELSEWHERE]);
    await user.type(input(/Luni/), '6');
    await save(user);
    refuse(await nextRequest('PUT', `${PLAN}/template-oil`), 409, 'STALE_VERSION');

    await user.click(await screen.findByRole('button', { name: 'Încarcă varianta salvată' }));
    await answer([{ ...ELSEWHERE, intervalKm: 8000, version: 3 }]);
    await waitFor(() => {
      expect(input(/Kilometri/).value).toBe('8.000');
    });
    await save(user);
    expect(bodyOf(await nextRequest('PUT', `${PLAN}/template-oil`))).toMatchObject({ version: 3 });
  });

  it('says so when somebody has stopped it meanwhile', async () => {
    await openApp(`${PAGE}/template-oil/done`, { as: 'MECHANIC' });
    await answer([]);
    await drawn();

    expect(textOf(await screen.findByRole('alert'))).toContain(
      'Lucrarea nu mai este pe lista mașinii.',
    );
    expect(screen.queryByRole('button', { name: 'Încearcă din nou' })).toBeNull();
  });

  it('is closed to those who only read', async () => {
    await openApp(`${PAGE}/new`, { as: 'READ_ONLY' });

    expect(await screen.findByRole('heading', { name: 'Nu ai acces aici' })).toBeTruthy();
  });
});
