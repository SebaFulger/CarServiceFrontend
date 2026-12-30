import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { filter, firstValueFrom } from 'rxjs';
import { currentUser } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { FakeWorkServer } from '../../testing/fake-work-server';
import { RECORD, VEHICLE } from '../../testing/records';
import { openWorkApp, WorkApp } from '../../testing/work-app';
import { ServiceRecord, ServiceRecordStatus } from '../core/api/models';
import { toProblem } from '../core/api/problem';
import { newRequestKey } from '../core/api/request-key';
import { OUTBOX } from '../core/device/outbox';
import { WaitingWork } from '../shared/waiting/waiting-work';
import { Work, workOf } from './work-changes';

const phone = new FakePhone('ios');
const NEW = { ...workOf(RECORD), vehicleId: VEHICLE.id, description: 'Discuri față' };

/** The pages use the same services as in a browser, and know nothing of the queue. */
describe('saving through the queue', () => {
  let server: FakeWorkServer;
  let app: WorkApp;

  beforeEach(async () => {
    phone.reset();
    server = new FakeWorkServer();
    Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => undefined });
    app = await openWorkApp(server);
    await app.signIn(currentUser('MECHANIC'));
  });

  afterEach(() => {
    app.kill();
  });

  const outbox = () => app.outbox;
  const records = () => app.records;
  const files = () => app.files;
  const create = (work = {}) =>
    firstValueFrom(records().create({ ...NEW, ...work }, newRequestKey()));
  const list = (query = {}) => firstValueFrom(records().list(query));

  async function addPhoto(serviceRecordId?: string): Promise<void> {
    await firstValueFrom(
      files()
        .add(
          { vehicleId: VEHICLE.id, serviceRecordId, kind: 'BEFORE', fileName: 'image.jpg' },
          new Blob(['x'], { type: 'image/jpeg' }),
          newRequestKey(),
        )
        .pipe(filter((event) => 'body' in event)),
    );
  }

  it('gives the answer of the server while there is a signal', async () => {
    const saved = await create();
    expect(saved.id).toBe('record-1');
    expect(await firstValueFrom(records().get(saved.id))).toMatchObject({ total: 640 });
  });

  it('gives the job as it waits when there is none, and its page opens', async () => {
    server.reachable = false;
    const saved = await create();
    await addPhoto(saved.id);

    expect(saved.id).toMatch(/^waiting-/);
    expect(await firstValueFrom(records().get(saved.id))).toMatchObject({
      description: 'Discuri față',
      total: 0,
    });
    const photos = await firstValueFrom(
      files().list({ vehicleId: VEHICLE.id, serviceRecordId: saved.id }),
    );
    expect(photos).toMatchObject({
      items: [{ fileName: 'image.jpg', url: 'blob:photo' }],
      totalItems: 1,
    });
  });

  it('keeps the old address of a job alive after it has arrived', async () => {
    server.reachable = false;
    const { id } = await create();
    server.reachable = true;
    await outbox().sendAll();

    expect(await firstValueFrom(records().get(id))).toMatchObject({ id: 'record-1' });
    await firstValueFrom(records().update(id, { ...NEW, mileageKm: 143000, version: 1 }, 'key-2'));
    expect(server.records.get('record-1')?.mileageKm).toBe(143000);
  });

  it('puts what waits into the lists, but only where it belongs', async () => {
    const old = server.add();
    await firstValueFrom(records().get(old.id));
    server.reachable = false;
    await create({ status: 'IN_PROGRESS' });
    await firstValueFrom(
      records().update(old.id, { ...workOf(old), description: 'Ulei', version: 1 }, 'key-1'),
    );
    server.reachable = true;
    // The list is asked for before anything has been sent.
    server.refuses = ({ method }) =>
      method === 'GET' ? undefined : { status: 503, code: 'SERVICE_UNAVAILABLE' };

    const descriptions = async (query = {}) =>
      (await list(query)).items.map(({ description }) => description);
    expect(await descriptions()).toEqual(['Discuri față', 'Ulei']);
    expect(await descriptions({ status: 'DONE' })).toEqual(['Ulei']);
    expect(await descriptions({ q: 'discuri' })).toEqual(['Discuri față', 'Ulei']);
    expect(await descriptions({ page: 1 })).toEqual(['Ulei']);
  });

  describe('when the form of a job that waits is open', () => {
    const save = async (from: ServiceRecord, work: Partial<Work>) => {
      const body = { ...workOf(from), ...work, version: from.version };
      const saving = firstValueFrom(records().update(from.id, body, newRequestKey()));
      return saving.then(
        ({ id }) => id,
        (error: unknown) => toProblem(error).code,
      );
    };

    it('it can be saved until it is right, and leaving it costs only the last slip', async () => {
      server.reachable = false;
      const waiting = await create({ mileageKm: 1 });
      await addPhoto(waiting.id);
      server.reachable = true;
      await outbox().sendAll();
      const shown = await firstValueFrom(records().get(waiting.id));

      expect(await save(shown, { mileageKm: 2, description: 'Discuri spate' })).toBe(
        'MILEAGE_CONFLICT',
      );
      expect(outbox().entries()).toMatchObject([
        { kind: 'new', state: 'stopped', problem: { code: 'MILEAGE_CONFLICT' } },
        { kind: 'photo', state: 'queued' },
      ]);
      // The form still shows what it has sent. The person takes one of the two back.
      expect(await save(shown, { mileageKm: 143000 })).toBe('record-1');
      expect(await outbox().sendAll()).toBe(true);
      expect([...server.records.values()]).toMatchObject([
        { mileageKm: 143000, description: 'Discuri față' },
      ]);
      expect(server.photos).toMatchObject([{ serviceRecordId: 'record-1' }]);
    });

    it('and the job arrives meanwhile, saving changes that one', async () => {
      await app.goToCellar();
      const waiting = await create();
      const shown = await firstValueFrom(records().get(waiting.id));
      app.comeBack();
      await outbox().sendAll();
      server.changeByColleague('record-1', { mileageKm: 143000 });

      expect(await save(shown, { description: 'Discuri spate' })).toBe('record-1');
      expect([...server.records.values()]).toMatchObject([
        { mileageKm: 143000, description: 'Discuri spate' },
      ]);
    });
  });

  it('marks a change on the page of its job, also when that was new a moment ago', async () => {
    const isDown = () => ({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    server.refuses = isDown;
    const waiting = await create({ description: 'Discuri' });
    const shown = await firstValueFrom(records().get(waiting.id));
    await firstValueFrom(
      records().update(waiting.id, { ...workOf(shown), warrantyNote: '6 luni', version: 0 }, 'key'),
    );
    server.refuses = ({ method }) => (method === 'PUT' ? isDown() : undefined);
    await outbox().sendAll();

    const { id } = await firstValueFrom(records().get(waiting.id));
    expect(id).toBe('record-1');
    const page = createEnvironmentInjector(
      [{ provide: OUTBOX, useValue: outbox() }, WaitingWork],
      TestBed.inject(EnvironmentInjector),
    );
    expect(page.get(WaitingWork).of(id)).toMatchObject({ kind: 'change', state: 'queued' });

    // The text of a colleague that it replaces is told there as well.
    server.changeByColleague(id, { warrantyNote: '24 luni' });
    server.refuses = () => undefined;
    expect(await outbox().sendAll()).toBe(true);
    expect(outbox().replaced()).toEqual([{ recordId: id, field: 'warrantyNote', text: '24 luni' }]);
  });

  it('needs a signal for anything else about a job that waits', async () => {
    server.reachable = false;
    const { id } = await create();
    server.reachable = true;
    server.refuses = () => ({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    const report = app.documents.serviceRecordReport(id);

    await expect(firstValueFrom(report)).rejects.toMatchObject({ status: 0 });
  });

  it('forgets a job that is deleted before it was sent', async () => {
    await app.goToCellar();
    const { id } = await create();
    await addPhoto(id);
    await firstValueFrom(records().delete(id));

    expect(outbox().entries()).toEqual([]);
    await expect(firstValueFrom(records().get(id))).rejects.toMatchObject({ status: 404 });
  });

  describe('lives with a server that is newer (ADR 0020)', () => {
    it('and gives back a status that it does not know untouched', async () => {
      const old = server.add({ status: 'ON_HOLD' as ServiceRecordStatus });
      const loaded = await firstValueFrom(records().get(old.id));
      server.changeByColleague(old.id, { mileageKm: 142900 });
      await firstValueFrom(
        records().update(old.id, { ...workOf(loaded), description: 'Ulei', version: 1 }, 'key-1'),
      );

      expect(server.records.get(old.id)).toMatchObject({
        status: 'ON_HOLD',
        description: 'Ulei',
        mileageKm: 142900,
      });
    });

    it('and keeps a job that was refused with a code it does not know', async () => {
      server.reachable = false;
      await create();
      server.reachable = true;
      server.refuses = () => ({ status: 409, code: 'SOMETHING_NEW' });
      await outbox().sendAll();

      expect(outbox().entries()).toMatchObject([
        { state: 'stopped', problem: { code: 'SOMETHING_NEW' } },
      ]);
    });
  });

  it('tells the form about a refusal, as without a queue', async () => {
    server.refuses = () => ({ status: 409, code: 'MILEAGE_CONFLICT' });
    const refused: unknown = await create().catch((error: unknown) => error);

    expect(toProblem(refused).code).toBe('MILEAGE_CONFLICT');
    expect(outbox().entries()).toEqual([]);
  });
});
