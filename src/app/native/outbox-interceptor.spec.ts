import { HttpBackend, provideHttpClient, withInterceptors } from '@angular/common/http';
import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { filter, firstValueFrom } from 'rxjs';
import { currentUser } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { FakeWorkServer } from '../../testing/fake-work-server';
import { RECORD, VEHICLE } from '../../testing/records';
import { DocumentsApi } from '../core/api/documents-api';
import { FilesApi } from '../core/api/files-api';
import { ServiceRecordStatus } from '../core/api/models';
import { toProblem } from '../core/api/problem';
import { newRequestKey } from '../core/api/request-key';
import { ServiceRecordsApi } from '../core/api/service-records-api';
import { workOf } from './work-changes';

const phone = new FakePhone('ios');
const NEW = { ...workOf(RECORD), vehicleId: VEHICLE.id, description: 'Discuri față' };

/** The pages use the same services as in a browser, and know nothing of the queue. */
describe('saving through the queue', () => {
  let server: FakeWorkServer;
  let injector: EnvironmentInjector;

  beforeEach(async () => {
    phone.reset();
    server = new FakeWorkServer();
    Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => undefined });
    const { outboxInterceptor } = await import('./outbox-interceptor');
    const { PhoneOutbox } = await import('./phone-outbox');
    const { PhoneCopy } = await import('./phone-copy');
    injector = createEnvironmentInjector(
      [
        provideHttpClient(withInterceptors([outboxInterceptor])),
        { provide: HttpBackend, useValue: { handle: server.answer } },
        PhoneOutbox,
        PhoneCopy,
        ServiceRecordsApi,
        FilesApi,
        DocumentsApi,
      ],
      TestBed.inject(EnvironmentInjector),
    );
    await injector.get(PhoneOutbox).open(currentUser('MECHANIC'));
  });

  afterEach(async () => {
    (await outbox()).close();
  });

  const outbox = async () => injector.get((await import('./phone-outbox')).PhoneOutbox);
  const records = () => injector.get(ServiceRecordsApi);
  const files = () => injector.get(FilesApi);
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
    await (await outbox()).sendAll();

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

  it('needs a signal for anything else about a job that waits', async () => {
    server.reachable = false;
    const { id } = await create();
    server.reachable = true;
    server.refuses = () => ({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    const report = injector.get(DocumentsApi).serviceRecordReport(id);

    await expect(firstValueFrom(report)).rejects.toMatchObject({ status: 0 });
  });

  it('forgets a job that is deleted before it was sent', async () => {
    server.reachable = false;
    const { id } = await create();
    await addPhoto(id);
    await firstValueFrom(records().delete(id));

    expect((await outbox()).entries()).toEqual([]);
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
      await (await outbox()).sendAll();

      expect((await outbox()).entries()).toMatchObject([
        { state: 'stopped', problem: { code: 'SOMETHING_NEW' } },
      ]);
    });
  });

  it('tells the form about a refusal, as without a queue', async () => {
    server.refuses = () => ({ status: 409, code: 'MILEAGE_CONFLICT' });
    const refused: unknown = await create().catch((error: unknown) => error);

    expect(toProblem(refused).code).toBe('MILEAGE_CONFLICT');
    expect((await outbox()).entries()).toEqual([]);
  });
});
