import { TestBed } from '@angular/core/testing';
import { screen, waitFor, within } from '@testing-library/dom';
import { UserEvent } from '@testing-library/user-event';
import { bodyOf, loseConnection, nextRequest } from '../../../testing/api';
import { FakePageMemory } from '../../../testing/fake-page-memory';
import { drawn, openApp, textOf } from '../../../testing/open-app';
import { OIL_DUE, pageOf, RECORD, TEMPLATE, VEHICLE } from '../../../testing/records';
import {
  JobTemplate,
  Maintenance,
  MaintenanceInterval,
  Role,
  ServiceRecord,
} from '../../core/api/models';
import { PAGE_MEMORY } from '../../core/device/page-memory';

const RECORDS = '/api/v1/service-records';
const RECORD_URL = `${RECORDS}/record-oil`;
const VEHICLE_URL = '/api/v1/vehicles/vehicle-logan';
const PLAN = `${VEHICLE_URL}/maintenance`;
const TEMPLATES = '/api/v1/job-templates';

function template(id: string, name: string, maintenance: MaintenanceInterval): JobTemplate {
  return { ...TEMPLATE, id, name, maintenance };
}

const BELT = template('template-belt', 'Distribuție', { intervalKm: 60000 });
const PADS = template('template-pads', 'Plăcuțe față', {});
const TYRES = template('template-tyres', 'Anvelope', { intervalMonths: 6 });
const ALL = [TYRES, BELT, PADS, TEMPLATE];

const BELT_DUE: Maintenance = {
  jobTemplate: { id: 'template-belt', name: 'Distribuție' },
  intervalKm: 60000,
  ownInterval: false,
  lastDoneOn: '2021-04-02',
  lastDoneKm: 80000,
  nextDueKm: 140000,
  estimated: false,
  version: 1,
};

describe('what was done, in the form of a job', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-22T10:00:00Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const ticks = () => within(screen.getByRole('group', { name: 'Ce se reface la interval' }));
  const names = () =>
    ticks()
      .getAllByRole<HTMLInputElement>('checkbox')
      .map((box) => [textOf(box.closest('label') ?? box), box.checked]);
  const box = (name: string) => ticks().getByRole<HTMLInputElement>('checkbox', { name });
  const save = () => screen.getByRole('button', { name: 'Salvează lucrarea' });

  async function openNew(
    plan: readonly Maintenance[],
    { templates = ALL, as = 'MECHANIC' }: { templates?: JobTemplate[]; as?: Role } = {},
  ): Promise<UserEvent> {
    const user = await openApp('/vehicles/vehicle-logan/service-records/new', { as });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    (await nextRequest('GET', TEMPLATES)).flush(pageOf(templates));
    (await nextRequest('GET', PLAN)).flush({ items: plan });
    await screen.findByLabelText('Kilometraj');
    await drawn();
    return user;
  }

  async function openEdit(record: Partial<ServiceRecord>): Promise<UserEvent> {
    const user = await openApp('/service-records/record-oil/edit', { as: 'MECHANIC' });
    (await nextRequest('GET', RECORD_URL)).flush({ ...RECORD, ...record });
    (await nextRequest('GET', TEMPLATES)).flush(pageOf(ALL));
    (await nextRequest('GET', PLAN)).flush({ items: [] });
    await screen.findByRole('group', { name: 'Ce se reface la interval' });
    return user;
  }

  async function fillIn(user: UserEvent, mileage = '142380'): Promise<void> {
    await user.type(screen.getByLabelText('Kilometraj'), mileage);
    await user.type(screen.getByLabelText('Ce s-a lucrat'), 'Revizie');
  }

  it('offers what comes back, that of this car first, and sends what was ticked', async () => {
    const user = await openNew([OIL_DUE]);
    expect(names()).toEqual([
      ['Schimb ulei', false],
      ['Anvelope', false],
      ['Distribuție', false],
    ]);

    await fillIn(user);
    await user.click(box('Schimb ulei'));
    await user.click(box('Distribuție'));
    await user.click(box('Distribuție'));
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
      jobTemplateIds: ['template-oil'],
    });
  });

  it('ticks the usual job that fills in the form, also one that never comes back by itself', async () => {
    const user = await openNew([]);
    await user.click(screen.getByRole('button', { name: 'Adaugă o lucrare obișnuită' }));
    await user.click(await screen.findByRole('button', { name: 'Plăcuțe față' }));
    await waitFor(() => {
      expect(box('Plăcuțe față').checked).toBe(true);
    });

    await user.click(screen.getByRole('button', { name: 'Scoate ce am adăugat' }));
    await waitFor(() => {
      expect(ticks().queryByRole('checkbox', { name: 'Plăcuțe față' })).toBeNull();
    });
  });

  it('leaves a tick that was there before the usual job was filled in and taken out', async () => {
    const user = await openNew([]);
    await user.click(box('Schimb ulei'));
    await user.click(screen.getByRole('button', { name: 'Adaugă o lucrare obișnuită' }));
    await user.click(await screen.findByRole('button', { name: 'Schimb ulei' }));
    await user.click(await screen.findByRole('button', { name: 'Scoate ce am adăugat' }));
    await drawn();

    expect(box('Schimb ulei').checked).toBe(true);
  });

  it('asks about what was due by the kilometres that were typed, and ticks it for a yes', async () => {
    const user = await openNew([BELT_DUE]);
    expect(screen.queryByText(/S-a făcut\?/)).toBeNull();
    await fillIn(user, '139999');
    expect(screen.queryByText(/S-a făcut\?/)).toBeNull();
    await user.clear(screen.getByLabelText('Kilometraj'));
    await user.type(screen.getByLabelText('Kilometraj'), '140000');

    expect(
      await screen.findByText('„Distribuție” era de făcut la 140.000 km. S-a făcut?'),
    ).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Da' }));

    await waitFor(() => {
      expect(screen.queryByText(/S-a făcut\?/)).toBeNull();
      expect(document.activeElement).toBe(box('Distribuție'));
    });
    expect(box('Distribuție').checked).toBe(true);
  });

  it('asks about what was due by its day only once the job is done, and only once', async () => {
    const user = await openNew([
      { ...BELT_DUE, nextDueKm: undefined, nextDueOn: '2026-12-22' },
      { ...OIL_DUE, nextDueKm: 200000, nextDueOn: '2026-12-23' },
    ]);
    const question = '„Distribuție” era de făcut pe 22 dec. 2026. S-a făcut?';
    expect(await screen.findByText(question)).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'În lucru' }));
    await waitFor(() => {
      expect(screen.queryByText(question)).toBeNull();
    });
    await user.click(screen.getByRole('radio', { name: 'Gata' }));
    await screen.findByText(question);

    await user.click(screen.getByRole('button', { name: 'Nu' }));
    await waitFor(() => {
      expect(screen.queryByText(/S-a făcut\?/)).toBeNull();
    });
    expect(box('Distribuție').checked).toBe(false);
    await user.click(screen.getByRole('radio', { name: 'În lucru' }));
    await user.click(screen.getByRole('radio', { name: 'Gata' }));
    await drawn();
    expect(screen.queryByText(/S-a făcut\?/)).toBeNull();
  });

  it('is saved without an answer', async () => {
    const user = await openNew([BELT_DUE]);
    await fillIn(user);
    await screen.findByText(/S-a făcut\?/);
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({ jobTemplateIds: [] });
  });

  it('can be ticked where nobody knows what this car is due for', async () => {
    const user = await openApp('/vehicles/vehicle-logan/service-records/new', { as: 'MECHANIC' });
    (await nextRequest('GET', VEHICLE_URL)).flush(VEHICLE);
    (await nextRequest('GET', TEMPLATES)).flush(pageOf(ALL));
    loseConnection(await nextRequest('GET', PLAN));
    await screen.findByRole('group', { name: 'Ce se reface la interval' });
    await fillIn(user);
    await user.click(box('Anvelope'));
    await user.click(save());

    expect(bodyOf(await nextRequest('POST', RECORDS))).toMatchObject({
      jobTemplateIds: ['template-tyres'],
    });
  });

  it('shows what is ticked already, also a usual job that is deleted or does not come back', async () => {
    const gone = { id: 'template-gone', name: 'Revizie mare' };
    const user = await openEdit({
      jobTemplates: [{ id: 'template-pads', name: 'Plăcuțe față' }, gone],
    });
    expect(names().filter(([, isTicked]) => isTicked)).toEqual([
      ['Plăcuțe față', true],
      ['Revizie mare', true],
    ]);

    await user.click(box('Plăcuțe față'));
    // It stays there, for whoever has cleared it by mistake.
    expect(box('Plăcuțe față').checked).toBe(false);
    await user.click(box('Anvelope'));
    await user.click(save());

    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({
      jobTemplateIds: ['template-gone', 'template-tyres'],
    });
  });

  it('leaves the types out where nobody knows them, so that the server keeps them', async () => {
    const user = await openEdit({ jobTemplates: undefined });
    await user.type(screen.getByLabelText('Ce s-a lucrat'), ' gata');
    await user.click(save());

    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).not.toHaveProperty('jobTemplateIds');
  });

  it('takes ten ticks and says so', async () => {
    const many = Array.from({ length: 11 }, (_, index) =>
      template(`template-${String(index)}`, `Lucrarea ${String(index)}`, { intervalMonths: 1 }),
    );
    const user = await openNew([], { templates: many });
    for (const { name } of many.slice(0, 10)) {
      await user.click(box(name));
    }

    expect(await screen.findByText('Poți bifa cel mult 10.')).toBeTruthy();
    expect(box('Lucrarea 10').disabled).toBe(true);
    await user.click(box('Lucrarea 3'));
    await drawn();
    expect(box('Lucrarea 10').disabled).toBe(false);
  });

  it('does not send eleven, which two people have ticked together', async () => {
    const eleven = Array.from({ length: 11 }, (_, index) => ({
      id: `template-${String(index)}`,
      name: `Lucrarea ${String(index)}`,
    }));
    const user = await openEdit({ jobTemplates: eleven });
    await user.click(save());

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByText('Poți bifa cel mult 10.'));
    });
    await user.click(box('Lucrarea 0'));
    await user.click(save());
    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({
      jobTemplateIds: eleven.slice(1).map(({ id }) => id),
    });
  });

  it('takes no room from a mechanic when nothing comes back', async () => {
    await openNew([], { templates: [PADS] });
    expect(screen.queryByRole('group', { name: 'Ce se reface la interval' })).toBeNull();
    expect(screen.queryByText(/la cât se refac/)).toBeNull();
  });

  it('tells an owner where to say how often a usual job comes back', async () => {
    await openNew([], { templates: [PADS], as: 'OWNER' });

    const link = await screen.findByRole<HTMLAnchorElement>('link', {
      name: 'Deschide-le într-o filă nouă',
    });
    expect(link.getAttribute('href')).toBe('/job-templates');
    expect(link.target).toBe('_blank');
  });

  it('keeps both ticks when the phone has stopped the app and a colleague has ticked another', async () => {
    const memory = new FakePageMemory();
    TestBed.overrideProvider(PAGE_MEMORY, { useValue: memory });
    const first = await openEdit({ jobTemplates: [] });
    await first.click(box('Anvelope'));
    memory.leaving.next();

    memory.restart();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    TestBed.overrideProvider(PAGE_MEMORY, { useValue: memory });
    const user = await openEdit({
      jobTemplates: [{ id: 'template-oil', name: 'Schimb ulei' }],
      version: 2,
    });
    await waitFor(() => {
      expect(names().filter(([, isTicked]) => isTicked)).toEqual([
        ['Anvelope', true],
        ['Schimb ulei', true],
      ]);
    });
    await user.click(save());

    expect(bodyOf(await nextRequest('PUT', RECORD_URL))).toMatchObject({
      jobTemplateIds: ['template-oil', 'template-tyres'],
      version: 2,
    });
  });
});
