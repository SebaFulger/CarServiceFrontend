import { HttpResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { eventually } from '../../testing/eventually';
import { currentUser } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { FakeWorkServer } from '../../testing/fake-work-server';
import { APPOINTMENT, RECORD, VEHICLE } from '../../testing/records';
import { openWorkApp, WorkApp } from '../../testing/work-app';
import { CurrentUser, ServiceRecord } from '../core/api/models';
import { newRequestKey } from '../core/api/request-key';
import { Work, workOf } from '../core/api/work';
import type { PhoneOutbox } from './phone-outbox';
import { entryOf } from './waiting-work';

const phone = new FakePhone('android');
const VLAD: CurrentUser = {
  ...currentUser('MECHANIC'),
  id: 'user-vlad',
  email: 'vlad@atelier-nord.test',
  fullName: 'Vlad Stănescu',
};
const IOANA = currentUser('OWNER');
const { vehicle: CAR } = RECORD;
const NEW = { ...workOf(RECORD), vehicleId: VEHICLE.id, description: 'Discuri față' };
const FILTER = { kind: 'PART', description: 'Filtru', quantity: 1, unitPrice: 45 } as const;
/** Fewer kilometres than the server believes. */
const TOO_FEW = 1;

describe('PhoneOutbox', () => {
  let server: FakeWorkServer;
  const apps: WorkApp[] = [];

  beforeEach(() => {
    phone.reset();
    server = new FakeWorkServer();
    Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => undefined });
  });

  function stopAll(): void {
    for (const app of apps.splice(0)) {
      app.kill();
    }
  }

  afterEach(() => {
    vi.useRealTimers();
    stopAll();
  });

  /**
   * A phone in somebody's hand. The same person on the same phone finds what they have left. It runs the app once: one
   * that went on would write its files anew while the next one reads them.
   */
  async function appOf(user: CurrentUser): Promise<WorkApp> {
    stopAll();
    const app = await openWorkApp(server);
    apps.push(app);
    await app.signIn(user);
    return app;
  }

  const openedBy = async (user: CurrentUser) => (await appOf(user)).outbox;

  /** Does this while the phone writes the first entry. */
  function whileSaving(meanwhile: () => Promise<void> | void): void {
    phone.beforeWriting = async (path) => {
      if (path.includes('/entry-')) {
        phone.beforeWriting = () => Promise.resolve();
        await meanwhile();
      }
    };
  }

  const create = (outbox: PhoneOutbox, work: Partial<Work> = {}) =>
    outbox.create(newRequestKey(), { ...NEW, ...work }, CAR);
  const change = (outbox: PhoneOutbox, before: ServiceRecord, work: Partial<Work>) =>
    outbox.change(
      newRequestKey(),
      before.id,
      { ...workOf(before), ...work },
      { before, shown: before },
    );
  /** In the form of a job that waits. */
  const correct = (outbox: PhoneOutbox, shown: ServiceRecord, work: Partial<Work>) =>
    outbox.change(newRequestKey(), shown.id, { ...workOf(shown), ...work }, { shown });
  const photo = (outbox: PhoneOutbox, serviceRecordId?: string) =>
    outbox.addPhoto(
      newRequestKey(),
      { vehicleId: VEHICLE.id, serviceRecordId, kind: 'BEFORE', fileName: 'image.jpg' },
      new Blob(['x'], { type: 'image/jpeg' }),
      CAR,
      () => undefined,
    );
  const bodyOf = (response: HttpResponse<unknown>) => response.body as ServiceRecord;
  const descriptions = () => [...server.records.values()].map(({ description }) => description);

  it('sends at once and gives back the answer of the server', async () => {
    const outbox = await openedBy(VLAD);
    const response = await create(outbox);

    expect(response.status).toBe(201);
    expect(bodyOf(response)).toMatchObject({ id: 'record-1', description: 'Discuri față' });
    expect(outbox.entries()).toEqual([]);
    expect([...phone.files.keys()].filter((path) => path.includes('entry-'))).toEqual([]);
  });

  it('keeps a job and its photos when there is no signal, and sends them after a start', async () => {
    server.reachable = false;
    const outbox = await openedBy(VLAD);
    const job = bodyOf(await create(outbox));
    await photo(outbox, job.id);
    await photo(outbox, job.id);

    expect(job.id).toMatch(/^waiting-/);
    expect(job).toMatchObject({ mechanic: { fullName: 'Vlad Stănescu' }, total: 0 });
    expect(outbox.entries()).toMatchObject([
      { kind: 'new', recordId: job.id, text: 'Discuri față', state: 'queued' },
      { kind: 'photo', recordId: job.id, text: 'image.jpg' },
      { kind: 'photo', recordId: job.id },
    ]);

    // The app was killed. Another one starts with nothing but its files.
    server.reachable = true;
    const later = await openedBy(VLAD);
    expect(await later.sendAll()).toBe(true);
    expect([...server.records.keys()]).toEqual(['record-1']);
    expect(server.photos.map(({ serviceRecordId }) => serviceRecordId)).toEqual([
      'record-1',
      'record-1',
    ]);
    // A page that still has the old address finds the job.
    expect(later.realId(job.id)).toBe('record-1');
  });

  it('makes 100 jobs of 100, although every first answer gets lost', async () => {
    const outbox = await openedBy(VLAD);
    const seen = new Set<string>();
    server.loses = () => {
      const [last] = server.log.slice(-1);
      const isFirst = last.startsWith('POST') && server.records.size > seen.size;
      if (isFirst) {
        seen.add(`${server.records.size}`);
      }
      return isFirst;
    };
    for (let count = 0; count < 100; count++) {
      await create(outbox, { mileageKm: 1000 + count });
    }
    while (!(await outbox.sendAll())) {
      // The next answer arrives.
    }

    expect(server.records.size).toBe(100);
    expect(new Set([...server.records.values()].map(({ mileageKm }) => mileageKm)).size).toBe(100);
  });

  describe('when a colleague has changed the job meanwhile', () => {
    it('puts both together, and tells whose text it has replaced', async () => {
      const before = server.add();
      server.changeByColleague(before.id, { mileageKm: 142900, warrantyNote: '24 luni' });
      const outbox = await openedBy(VLAD);
      const response = await change(outbox, before, {
        description: 'Ulei',
        warrantyNote: '6 luni',
      });

      expect(response.status).toBe(200);
      expect(server.records.get(before.id)).toMatchObject({
        description: 'Ulei',
        mileageKm: 142900,
        warrantyNote: '6 luni',
      });
      expect(outbox.replaced()).toEqual([
        { recordId: before.id, field: 'warrantyNote', text: '24 luni' },
      ]);
      const later = await openedBy(VLAD);
      expect(later.replaced()).toHaveLength(1);
      later.closeReplaced(before.id);
      await eventually(() => {
        expect(later.replaced()).toEqual([]);
      });
    });

    it.each([
      ['mine', [FILTER.description]],
      ['theirs', ['Discuri']],
    ] as const)('asks about the lines, and takes %s', async (whose, expected) => {
      const before = server.add();
      const theirs = { ...FILTER, description: 'Discuri' };
      server.changeByColleague(before.id, { lines: [theirs] });
      const outbox = await openedBy(VLAD);
      const shown = bodyOf(await change(outbox, before, { lines: [FILTER], description: 'Ulei' }));

      expect(shown.lines).toMatchObject([FILTER]);
      const [entry] = outbox.entries();
      expect(entry).toMatchObject({
        state: 'stopped',
        lines: { mine: [FILTER], theirs: [theirs] },
      });
      expect(server.records.get(before.id)?.description).toBe(before.description);

      await outbox.chooseLines(entry.id, whose);
      expect(await outbox.sendAll()).toBe(true);
      const after = server.records.get(before.id);
      expect(after?.lines.map(({ description }) => description)).toEqual(expected);
      expect(after?.description).toBe('Ulei');
    });
  });

  it('goes on asking about the lines when only something else is corrected', async () => {
    const before = server.add();
    server.changeByColleague(before.id, { lines: [{ ...FILTER, description: 'Discuri' }] });
    const outbox = await openedBy(VLAD);
    const shown = bodyOf(await change(outbox, before, { lines: [FILTER] }));
    await outbox.change(
      newRequestKey(),
      before.id,
      { ...workOf(shown), description: 'Ulei' },
      { shown },
    );

    expect(await outbox.sendAll()).toBe(false);
    expect(outbox.entries()).toMatchObject([{ state: 'stopped', text: 'Ulei' }]);
    expect(server.records.get(before.id)?.lines).toMatchObject([{ description: 'Discuri' }]);
  });

  describe('when the server refuses', () => {
    it('tells the form that is open, and keeps nothing', async () => {
      const outbox = await openedBy(VLAD);

      await expect(create(outbox, { mileageKm: TOO_FEW })).rejects.toMatchObject({ status: 409 });
      expect(outbox.entries()).toEqual([]);
    });

    it('later, it keeps the entry with the reason, and what does not depend on it goes on', async () => {
      server.reachable = false;
      const outbox = await openedBy(VLAD);
      const refused = bodyOf(await create(outbox, { mileageKm: TOO_FEW }));
      await photo(outbox, refused.id);
      await create(outbox);
      server.reachable = true;
      expect(await outbox.sendAll()).toBe(false);
      expect(server.records.size).toBe(1);
      expect(outbox.entries()).toMatchObject([
        { state: 'stopped', editable: true, problem: { code: 'MILEAGE_CONFLICT' } },
        { kind: 'photo', state: 'queued' },
      ]);

      // Corrected in its own form, it goes out with its photo.
      await correct(outbox, refused, { mileageKm: 143000 });
      expect(await outbox.sendAll()).toBe(true);
      expect(server.records.size).toBe(2);
      expect(server.photos).toHaveLength(1);
    });

    it('for all, as an app that is too old, nothing is tried and nothing is lost', async () => {
      server.reachable = false;
      const outbox = await openedBy(VLAD);
      await create(outbox);
      await create(outbox);
      server.reachable = true;
      server.refuses = () => ({ status: 426, code: 'CLIENT_TOO_OLD' });
      server.log.length = 0;

      expect(await outbox.sendAll()).toBe(false);
      expect(server.log).toHaveLength(1);
      expect(outbox.entries()).toMatchObject([{ state: 'queued' }, { state: 'queued' }]);
    });

    it('for today, because there was too much, it waits as long as it is told and gives nothing up', async () => {
      server.reachable = false;
      const outbox = await openedBy(VLAD);
      await create(outbox);
      await photo(outbox);
      server.reachable = true;
      server.log.length = 0;
      server.refuses = () => ({ status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 7200 });
      const timers = vi.spyOn(globalThis, 'setTimeout');

      expect(await outbox.sendAll()).toBe(false);
      expect(server.log).toHaveLength(1);
      expect(outbox.entries()).toMatchObject([{ state: 'queued' }, { state: 'queued' }]);
      expect(timers.mock.calls.map(([, time]) => time)).toContain(7200 * 1000);

      server.refuses = () => undefined;
      expect(await outbox.sendAll()).toBe(true);
      expect(server.records.size).toBe(1);
      expect(server.photos).toHaveLength(1);
    });

    it('with an error of its own, the next one gets its turn', async () => {
      server.reachable = false;
      const outbox = await openedBy(VLAD);
      await create(outbox, { mileageKm: TOO_FEW });
      await outbox.create(newRequestKey(), NEW, { ...CAR, id: 'vehicle-golf' });
      server.reachable = true;
      server.refuses = ({ body }) =>
        (body as Work | null)?.mileageKm === TOO_FEW
          ? { status: 500, code: 'INTERNAL_ERROR' }
          : undefined;
      await outbox.sendAll();

      expect(server.records.size).toBe(1);
      expect(outbox.entries()).toMatchObject([{ state: 'queued' }]);
    });
  });

  /** An admin has switched them off, or the storage does not answer. */
  describe('while the server takes no photos', () => {
    const uploads = () => server.log.filter((line) => line.includes('/uploads/')).length;

    beforeEach(() => {
      server.refuses = ({ url }) =>
        url.includes('/uploads/') ? { status: 503, code: 'UPLOADS_UNAVAILABLE' } : undefined;
    });

    it('sends every job all the same, and tries one of the photos and not each', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      await photo(app.outbox);
      await create(app.outbox, { description: 'Discuri' });
      await photo(app.outbox);
      await create(app.outbox, { description: 'Filtru' });
      app.comeBack();

      expect(await app.outbox.sendAll()).toBe(false);
      expect(descriptions()).toEqual(['Discuri', 'Filtru']);
      expect(app.outbox.entries()).toMatchObject([
        { kind: 'photo', state: 'queued', isHeldUp: true, editable: true },
        { kind: 'photo', state: 'queued', isHeldUp: true, editable: true },
      ]);
      // One for each time that somebody has asked: the signal that is back, and the button.
      expect(uploads()).toBeLessThanOrEqual(2);

      server.refuses = () => undefined;
      expect(await app.outbox.sendAll()).toBe(true);
      expect(server.photos).toHaveLength(2);
    });

    it('sends a job that was made on the phone, and its photos to that job once they can go', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      const job = bodyOf(await create(app.outbox));
      await photo(app.outbox, job.id);
      app.comeBack();
      await app.outbox.sendAll();
      expect(server.records.size).toBe(1);
      expect(app.outbox.entries()).toMatchObject([{ recordId: 'record-1', isHeldUp: true }]);

      // Days later, after a start.
      server.refuses = () => undefined;
      const later = await openedBy(VLAD);
      expect(await later.sendAll()).toBe(true);
      expect(server.photos).toMatchObject([{ serviceRecordId: 'record-1' }]);
    });

    it('sends no photo in vain with each job, and tries again after the usual pauses', async () => {
      const { outbox } = await appOf(VLAD);
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
      const answer = await photo(outbox);
      expect(answer.status).toBe(200);
      expect(uploads()).toBe(1);
      for (let count = 0; count < 3; count++) {
        expect((await create(outbox)).status).toBe(201);
      }
      expect((await photo(outbox)).status).toBe(200);
      expect(uploads()).toBe(1);

      await vi.advanceTimersByTimeAsync(5000);
      await eventually(() => {
        expect(uploads()).toBe(2);
      });
      await vi.advanceTimersByTimeAsync(20_000);
      expect(uploads()).toBe(2);
      server.refuses = () => undefined;
      await vi.advanceTimersByTimeAsync(10_000);
      await eventually(() => {
        expect(server.photos).toHaveLength(2);
        expect(outbox.entries()).toEqual([]);
      });
    });

    it('sends the jobs first as long as photos were refused the last time', async () => {
      const app = await appOf(VLAD);
      await photo(app.outbox);
      await app.goToCellar();
      await create(app.outbox);
      server.log.length = 0;
      app.comeBack();
      await app.outbox.sendAll();

      expect(server.log.slice(0, 2)).toEqual([
        'POST /service-records',
        'POST /uploads/attachments',
      ]);
    });

    it.each(['and the phone has noticed', 'and nobody has noticed yet'])(
      'says no longer that photos are what is missing once the signal is gone, %s',
      async (how) => {
        const app = await appOf(VLAD);
        await photo(app.outbox);
        expect(app.outbox.entries()).toMatchObject([{ isHeldUp: true }]);
        if (how === 'and the phone has noticed') {
          await app.goToCellar();
        } else {
          server.reachable = false;
        }
        expect(await app.outbox.sendAll()).toBe(false);
        expect(app.outbox.entries()).toMatchObject([{ isHeldUp: false }]);

        app.comeBack();
        await app.outbox.sendAll();
        expect(app.outbox.entries()).toMatchObject([{ isHeldUp: true }]);
      },
    );

    it('lets one of them be given up alone, because nothing of it has arrived', async () => {
      const { outbox } = await appOf(VLAD);
      await photo(outbox);
      await photo(outbox);

      expect(await outbox.giveUp(outbox.entries()[0].id)).toBe(true);
      expect(outbox.entries()).toHaveLength(1);
    });

    it('keeps a photo for as long as that lasts, without asking anybody', async () => {
      const first = await appOf(VLAD);
      await photo(first.outbox);
      first.kill();
      const later = Date.now() + 40 * 24 * 60 * 60_000;
      vi.spyOn(Date, 'now').mockReturnValue(later);
      server.refuses = () => undefined;
      const outbox = await openedBy(VLAD);

      expect(await outbox.sendAll()).toBe(true);
      expect(server.photos).toHaveLength(1);
    });

    it('does not take a photo twice whose answer got lost before', async () => {
      const app = await appOf(VLAD);
      const { refuses } = server;
      server.refuses = () => undefined;
      server.loses = () => uploads() > 0;
      await photo(app.outbox);
      expect(server.photos).toHaveLength(1);
      server.loses = () => false;
      server.refuses = refuses;
      expect(await app.outbox.sendAll()).toBe(false);
      expect(app.outbox.entries()).toMatchObject([{ isHeldUp: true, editable: false }]);

      server.refuses = () => undefined;
      expect(await app.outbox.sendAll()).toBe(true);
      expect(server.photos).toHaveLength(1);
    });

    it('gets a new copy once the jobs are on the server, although photos still wait', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      await photo(app.outbox);
      await create(app.outbox);
      app.comeBack();
      const refresh = vi.spyOn(app.copy, 'refresh');
      await app.outbox.sendAll();

      expect(refresh).toHaveBeenCalled();
    });
  });

  it('changes a job that was never sent instead of sending it twice', async () => {
    const app = await appOf(VLAD);
    await app.goToCellar();
    const job = bodyOf(await create(app.outbox));
    expect(app.outbox.entries()).toMatchObject([{ state: 'queued', editable: true }]);
    await correct(app.outbox, job, { description: 'Discuri și plăcuțe' });
    app.comeBack();

    expect(await app.outbox.sendAll()).toBe(true);
    expect([...server.records.values()]).toMatchObject([
      { description: 'Discuri și plăcuțe', version: 1 },
    ]);
  });

  it('sends the appointment of a job along, also when the job was corrected before it could go', async () => {
    const app = await appOf(VLAD);
    await app.goToCellar();
    const planned = { ...NEW, appointmentId: 'appointment-1' };
    const job = bodyOf(await app.outbox.create(newRequestKey(), planned, CAR));
    await correct(app.outbox, job, { description: 'Discuri și plăcuțe' });
    app.comeBack();
    const sent: unknown[] = [];
    server.refuses = ({ method, url, body }) => {
      if (method === 'POST' && url.endsWith('/service-records')) {
        sent.push(body);
      }
      return undefined;
    };

    expect(await app.outbox.sendAll()).toBe(true);
    expect(sent).toMatchObject([
      { appointmentId: 'appointment-1', description: 'Discuri și plăcuțe' },
    ]);
  });

  describe('a job that was begun from an appointment', () => {
    const PLANNED = { ...NEW, status: 'IN_PROGRESS', appointmentId: APPOINTMENT.id } as const;

    async function begin(app: WorkApp, work: Partial<Work> = {}): Promise<ServiceRecord> {
      return bodyOf(await app.outbox.create(newRequestKey(), { ...PLANNED, ...work }, CAR));
    }

    it('shows the appointment as it will be, and as before once it is given up', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      const job = await begin(app);

      expect(app.outbox.withWork(APPOINTMENT)).toEqual({
        ...APPOINTMENT,
        status: 'IN_SHOP',
        serviceRecordId: job.id,
      });
      expect(app.outbox.withWork({ ...APPOINTMENT, id: 'appointment-2' }).status).toBe('CONFIRMED');
      expect(app.outbox.appointmentOf(job.id)).toBe('appointment-1');
      await app.outbox.giveUp(entryOf(job.id));
      expect(app.outbox.withWork(APPOINTMENT)).toEqual(APPOINTMENT);
      expect(app.outbox.appointmentOf(job.id)).toBeUndefined();
    });

    it.each([
      ['CONFIRMED', 'IN_PROGRESS', 'IN_SHOP'],
      ['CONFIRMED', 'DONE', 'DONE'],
      ['REQUESTED', 'IN_PROGRESS', 'REQUESTED'],
      ['CANCELLED', 'IN_PROGRESS', 'CANCELLED'],
      ['IN_SHOP', 'DONE', 'DONE'],
    ] as const)('turns one that is %s with a job that is %s into %s', async (is, job, becomes) => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      await begin(app, { status: job });

      expect(app.outbox.withWork({ ...APPOINTMENT, status: is }).status).toBe(becomes);
    });

    it('gives an unknown car to the appointment, and leaves one for another car alone', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      await begin(app);
      const unknown = { ...APPOINTMENT, vehicle: undefined, customer: undefined };
      const other = { ...APPOINTMENT, vehicle: { ...CAR, id: 'vehicle-golf' } };

      expect(app.outbox.withWork(unknown)).toMatchObject({
        vehicle: CAR,
        customer: VEHICLE.customer,
        status: 'IN_SHOP',
      });
      expect(app.outbox.withWork(other)).toEqual(other);
    });

    it('is done with the job, also when that one is on the server already', async () => {
      const record = server.add({ status: 'IN_PROGRESS' });
      const begun = { ...APPOINTMENT, status: 'IN_SHOP', serviceRecordId: record.id } as const;
      const app = await appOf(VLAD);
      await app.goToCellar();
      await change(app.outbox, record, { description: 'Ulei' });
      expect(app.outbox.withWork(begun).status).toBe('IN_SHOP');
      await change(app.outbox, app.outbox.withWaiting(record), { status: 'DONE' });

      expect(app.outbox.withWork(begun).status).toBe('DONE');
    });

    it.each([
      ['no newer copy comes', false],
      ['one comes that was made before', true],
    ])('is not offered again when the signal goes and %s', async (_what, isOnItsWay) => {
      server.appointments.set(APPOINTMENT.id, APPOINTMENT);
      const app = await appOf(VLAD);
      await app.goToCellar();
      await begin(app);
      app.copy.heard();
      server.reachable = true;
      let arrive: (() => void) | undefined;
      server.delays = (way, { url }) =>
        way === 'back' && url.endsWith('/offline-copy') && arrive === undefined
          ? new Promise((resolve) => (arrive = resolve))
          : undefined;
      const copying = isOnItsWay ? app.copy.refresh(VLAD, app.session.sitting) : Promise.resolve();
      await eventually(() => {
        expect(arrive !== undefined).toBe(isOnItsWay);
      });
      server.sendsCopies = false;
      await app.outbox.sendAll();
      server.delays = () => undefined;
      arrive?.();
      await copying;
      await app.goToCellar();

      expect(await firstValueFrom(app.appointments.get(APPOINTMENT.id))).toMatchObject({
        status: 'IN_SHOP',
        serviceRecordId: 'record-1',
      });
      expect(await firstValueFrom(app.records.get('record-1'))).toMatchObject({ id: 'record-1' });
    });
  });

  it('tells nobody that they have replaced a colleague when it was their own text', async () => {
    const before = server.add();
    const app = await appOf(VLAD);
    await app.goToCellar();
    await change(app.outbox, before, { description: 'Ulei' });
    await change(app.outbox, app.outbox.withWaiting(before), { description: 'Ulei și filtru' });
    app.comeBack();

    expect(await app.outbox.sendAll()).toBe(true);
    expect(descriptions()).toEqual(['Ulei și filtru']);
    expect(app.outbox.replaced()).toEqual([]);
  });

  it('takes a new key for whatever a person changes, but keeps it when it only puts two changes together', async () => {
    const before = server.add();
    const outbox = await openedBy(VLAD);
    server.changeByColleague(before.id, { mileageKm: 142900 });
    // The merged one arrives, and its answer gets lost.
    server.loses = () => server.records.get(before.id)?.description === 'Ulei';
    await change(outbox, before, { description: 'Ulei' });
    server.loses = () => false;
    const [first] = server.keysOf('PUT');
    const shown = outbox.withWaiting(before);
    const work = { ...workOf(shown), warrantyNote: '6 luni' };
    server.reachable = false;
    await outbox.change(newRequestKey(), before.id, work, { before, shown });
    server.reachable = true;
    server.changeByColleague(before.id, { mileageKm: 143000 });
    expect(await outbox.sendAll()).toBe(true);

    // Refused as stale means that nothing was done, so the key is unused. A repeat after that is harmless.
    const keys = server.keysOf('PUT');
    expect(new Set(keys).size).toBe(2);
    expect(keys.filter((key) => key === first).length).toBeGreaterThan(1);
    expect(server.records.get(before.id)).toMatchObject({
      description: 'Ulei',
      warrantyNote: '6 luni',
      mileageKm: 143000,
    });
    expect(outbox.replaced()).toEqual([]);
  });

  it('puts a change behind a job that may have arrived already', async () => {
    const outbox = await openedBy(VLAD);
    server.loses = () => server.records.size === 1 && server.log.length === 1;
    const job = bodyOf(await create(outbox));
    expect(outbox.entries()).toMatchObject([{ editable: false }]);
    server.reachable = false;
    await correct(outbox, job, { description: 'Discuri și plăcuțe' });
    server.reachable = true;

    expect(await outbox.sendAll()).toBe(true);
    expect([...server.records.values()]).toMatchObject([
      { description: 'Discuri și plăcuțe', version: 2 },
    ]);
  });

  it('gives a job up together with everything that was meant for it', async () => {
    const app = await appOf(VLAD);
    const { outbox } = app;
    await app.goToCellar();
    const job = bodyOf(await create(outbox));
    await photo(outbox, job.id);
    await photo(outbox);
    await outbox.giveUp(outbox.entries()[0].id);

    expect(outbox.entries()).toMatchObject([{ kind: 'photo', recordId: undefined }]);
  });

  describe('when the phone stops the app halfway', () => {
    const files = (start: string) =>
      [...phone.files.keys()].filter((path) => path.includes(`/${start}`));

    async function twoPhotos(): Promise<PhoneOutbox> {
      server.reachable = false;
      const outbox = await openedBy(VLAD);
      await photo(outbox);
      await photo(outbox);
      return outbox;
    }

    it.each([
      ['after the photo and before its entry', (entry: string) => phone.files.delete(entry)],
      [
        'in the middle of the entry',
        (entry: string) => phone.files.set(entry, { data: 'bm90IGFsbCBvZiBpdA==' }),
      ],
    ])('%s, nothing of that photo stays', async (_, stop) => {
      await twoPhotos();
      const [entry] = files('entry-');
      stop(entry);
      const later = await openedBy(VLAD);

      expect(later.entries()).toHaveLength(1);
      expect(files('entry-')).toHaveLength(1);
      expect(files('photo-')).toHaveLength(1);
      server.reachable = true;
      expect(await later.sendAll()).toBe(true);
      expect(server.photos).toHaveLength(1);
      expect(files('photo-')).toEqual([]);
    });

    it('a photo stays whose entry cannot be read just now', async () => {
      await twoPhotos();
      const [entry] = files('entry-');
      const content = phone.files.get(entry);
      phone.unreadable.add(entry);
      expect((await openedBy(VLAD)).entries()).toHaveLength(1);

      phone.unreadable.clear();
      expect(phone.files.get(entry)).toBe(content);
      expect((await openedBy(VLAD)).entries()).toHaveLength(2);
      expect(files('photo-')).toHaveLength(2);
    });

    it('a photo that is just being added is not taken for one of these', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      let back: Promise<void> | undefined;
      // The session ends, and the same person signs in again before the entry is there.
      whileSaving(() => {
        app.session.end();
        back = app.signIn(VLAD);
      });
      await photo(app.outbox);
      await back;

      expect(files('photo-')).toHaveLength(1);
      expect(app.outbox.entries()).toHaveLength(1);
      expect((await openedBy(VLAD)).entries()).toHaveLength(1);
    });
  });

  describe('when somebody else signs in meanwhile', () => {
    const DAN = {
      ...VLAD,
      id: 'user-dan',
      email: 'dan@atelier-nord.test',
      fullName: 'Dan Pop',
    };

    it('what was just being saved stays with the person who wrote it', async () => {
      const app = await appOf(VLAD);
      let next: Promise<void> | undefined;
      whileSaving(() => {
        app.session.end();
        next = app.signIn(DAN);
      });
      await create(app.outbox);
      await next;

      expect(await app.outbox.sendAll()).toBe(true);
      expect(server.records.size).toBe(0);
      // Or it is sent at once.
      server.reachable = false;
      expect((await openedBy(VLAD)).entries()).toHaveLength(1);
    });

    it('what is saved after the end lies nowhere, so nobody hears that it was kept', async () => {
      const { outbox, session } = await appOf(VLAD);
      const saving = outbox.create(newRequestKey(), NEW, Promise.resolve(CAR));
      session.end();
      // It was begun before the end, so it is kept.
      expect((await saving).status).toBe(200);

      await expect(create(outbox)).rejects.toMatchObject({ error: { code: 'SESSION_ENDED' } });
      // Or it is sent at once.
      server.reachable = false;
      expect((await openedBy(VLAD)).entries()).toHaveLength(1);
    });

    it.each([
      ['has arrived', () => undefined],
      ['was refused', () => ({ status: 409, code: 'MILEAGE_CONFLICT' })],
      ['has got lost', () => ({ status: 503, code: 'SERVICE_UNAVAILABLE' })],
    ])('an answer that comes after that is not theirs, whether it %s', async (_, answer) => {
      const app = await appOf(VLAD);
      let next: Promise<void> | undefined;
      server.refuses = () => {
        // While the server thinks about it.
        app.session.end();
        next = app.signIn(DAN);
        server.refuses = () => undefined;
        return answer();
      };
      await create(app.outbox);
      await next;

      expect(await app.outbox.sendAll()).toBe(true);
      expect(app.outbox.entries()).toEqual([]);
      const later = await openedBy(VLAD);
      expect(await later.sendAll()).toBe(true);
      expect(server.records.size).toBe(1);
    });

    it.each(['the same person', 'somebody else'])(
      'and an answer never comes, %s can still send',
      async (who) => {
        const app = await appOf(VLAD);
        server.delays = (way) => (way === 'back' ? new Promise(() => undefined) : undefined);
        const saving = create(app.outbox);
        await eventually(() => {
          expect(server.records.size).toBe(1);
        });
        app.session.end();
        await saving;
        server.delays = () => undefined;

        await app.signIn(who === 'somebody else' ? DAN : VLAD);
        await create(app.outbox, { description: 'Bujii' });
        expect(await app.outbox.sendAll()).toBe(true);
        expect(descriptions()).toEqual(['Discuri față', 'Bujii']);
      },
    );
  });

  describe('when the server refuses one with something behind it', () => {
    const isDown = () => ({ status: 503, code: 'SERVICE_UNAVAILABLE' });

    it('the later change of a job goes out together with the correction', async () => {
      const before = server.add();
      const outbox = await openedBy(VLAD);
      server.refuses = isDown;
      await change(outbox, before, { mileageKm: TOO_FEW });
      const shown = outbox.withWaiting(before);
      await change(outbox, shown, { warrantyNote: '6 luni' });
      expect(outbox.entries()).toHaveLength(2);
      server.refuses = () => undefined;

      expect(await outbox.sendAll()).toBe(false);
      expect(outbox.entries()).toMatchObject([
        { state: 'stopped', editable: true, problem: { code: 'MILEAGE_CONFLICT' } },
      ]);
      await correct(outbox, outbox.withWaiting(before), { mileageKm: 143000 });
      expect(await outbox.sendAll()).toBe(true);
      expect(server.records.get(before.id)).toMatchObject({
        mileageKm: 143000,
        warrantyNote: '6 luni',
      });
    });

    it('the later change of a new job goes into it, with its photo', async () => {
      const outbox = await openedBy(VLAD);
      server.refuses = isDown;
      const job = bodyOf(await create(outbox, { mileageKm: TOO_FEW }));
      await photo(outbox, job.id);
      await correct(outbox, job, { warrantyNote: '6 luni' });
      server.refuses = () => undefined;
      await outbox.sendAll();
      expect(outbox.entries()).toMatchObject([
        { kind: 'new', state: 'stopped' },
        { kind: 'photo', state: 'queued' },
      ]);

      await correct(outbox, outbox.workFor(job.id)?.shown ?? job, { mileageKm: 143000 });
      expect(await outbox.sendAll()).toBe(true);
      expect([...server.records.values()]).toMatchObject([
        { mileageKm: 143000, warrantyNote: '6 luni' },
      ]);
      expect(server.photos).toHaveLength(1);
    });

    it('goes on by itself when nobody knew what became of the first, and that is given up', async () => {
      const before = server.add();
      const outbox = await openedBy(VLAD);
      server.refuses = isDown;
      await change(outbox, before, { description: 'Ulei' });
      await change(outbox, outbox.withWaiting(before), { warrantyNote: '6 luni' });
      // A page of something on the way, which knows nothing of the server.
      server.refuses = () => ({ status: 403 });
      await outbox.sendAll();
      server.refuses = () => undefined;
      const [unclear] = outbox.entries();
      expect(unclear).toMatchObject({ state: 'stopped', editable: false });

      await outbox.giveUp(unclear.id);
      expect(await outbox.sendAll()).toBe(true);
      expect(server.records.get(before.id)).toMatchObject({
        description: before.description,
        warrantyNote: '6 luni',
      });
    });
  });

  describe('makes one job of a corrected one', () => {
    it('when the queue begins while the correction is being written', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      const job = bodyOf(await create(app.outbox));
      whileSaving(() => {
        app.comeBack();
      });
      await correct(app.outbox, job, { description: 'Discuri și plăcuțe' });

      expect(await app.outbox.sendAll()).toBe(true);
      expect(descriptions()).toEqual(['Discuri și plăcuțe']);
    });

    it('when the phone stops the app after the new file and before the old one is deleted', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      const job = bodyOf(await create(app.outbox));
      const files = new Map(phone.files);
      await correct(app.outbox, job, { description: 'Discuri și plăcuțe' });
      for (const [path, file] of files) {
        phone.files.set(path, phone.files.get(path) ?? file);
      }
      app.kill();
      server.reachable = true;

      expect(await (await openedBy(VLAD)).sendAll()).toBe(true);
      expect(descriptions()).toEqual(['Discuri și plăcuțe']);
    });
  });

  it.each([
    ['refused', { mileageKm: TOO_FEW }, true],
    ['taken', {}, false],
  ])(
    'waits for the answer when what is being sent is given up, and it is %s',
    async (_, work, isGone) => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      await create(app.outbox, work);
      const [{ id }] = app.outbox.entries();
      let given: Promise<boolean> | undefined;
      server.refuses = () => {
        given ??= app.outbox.giveUp(id);
        return undefined;
      };
      app.comeBack();
      await app.outbox.sendAll();

      expect(await given).toBe(isGone);
      expect(app.outbox.entries()).toEqual([]);
      expect(server.records.size).toBe(isGone ? 0 : 1);
    },
  );

  it('writes nothing any more into a folder that was deleted meanwhile', async () => {
    const app = await appOf(VLAD);
    whileSaving(() => app.session.signOut());
    await create(app.outbox);

    expect([...phone.files.keys()].filter((path) => path.includes('/people/'))).toEqual([]);
  });

  describe('after four weeks', () => {
    const DAY = 24 * 60 * 60_000;

    /** The answer got lost, so the job may be there or not. */
    async function sentWithoutAnswer(): Promise<void> {
      const app = await appOf(VLAD);
      server.loses = () => server.log.length > 0;
      await create(app.outbox);
      server.loses = () => false;
      app.kill();
    }

    it.each([
      ['by the clock of the phone', 0],
      ['by that of the server, when the one of the phone has stopped', 29 * DAY],
    ])('it asks before it sends something a second time, %s', async (_, ahead) => {
      await sentWithoutAnswer();
      expect(server.records.size).toBe(1);
      const later = Date.now() + 29 * DAY;
      vi.spyOn(Date, 'now').mockReturnValue(later - ahead);
      server.now = () => later;
      const outbox = await openedBy(VLAD);

      expect(await outbox.sendAll()).toBe(false);
      expect(outbox.entries()).toMatchObject([
        { state: 'stopped', problem: { code: 'MAYBE_SENT' } },
      ]);
      expect(server.log).toHaveLength(1);

      // The person has looked, and it is not there.
      server.records.clear();
      server.now = () => later + 2 * DAY;
      outbox.retry(outbox.entries()[0].id);
      // The entry goes once the answer is here, and that is after the server has the job.
      await eventually(() => {
        expect(outbox.entries()).toEqual([]);
      });
      expect(server.records.size).toBe(1);
    });

    it('it counts from the first time, because the server does so too', async () => {
      await sentWithoutAnswer();
      const start = Date.now();
      const now = vi.spyOn(Date, 'now').mockReturnValue(start + 27 * DAY);
      server.loses = () => true;
      const again = await appOf(VLAD);
      await again.outbox.sendAll();
      expect(new Set(server.keysOf('POST')).size).toBe(1);
      const tries = server.log.length;
      again.kill();
      server.loses = () => false;
      now.mockReturnValue(start + 31 * DAY);
      const outbox = await openedBy(VLAD);

      expect(await outbox.sendAll()).toBe(false);
      expect(outbox.entries()).toMatchObject([{ problem: { code: 'MAYBE_SENT' } }]);
      expect(server.log).toHaveLength(tries);
    });

    it('what was never sent still goes by itself', async () => {
      const app = await appOf(VLAD);
      await app.goToCellar();
      await create(app.outbox);
      app.kill();
      server.reachable = true;
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 40 * DAY);
      const outbox = await openedBy(VLAD);

      expect(await outbox.sendAll()).toBe(true);
      expect(server.records.size).toBe(1);
    });

    it('nothing stays of people who do not come back, also if nobody signs in', async () => {
      server.reachable = false;
      const { outbox, session } = await appOf(VLAD);
      await photo(outbox);
      session.end();
      const people = () => [...phone.files.keys()].filter((path) => path.includes('/people/'));
      const start = Date.now();
      const now = vi.spyOn(Date, 'now').mockReturnValue(start + 29 * DAY);
      await outbox.lookAfterOthers();
      expect(people()).not.toEqual([]);

      now.mockReturnValue(start + 31 * DAY);
      await outbox.lookAfterOthers();
      expect(people()).toEqual([]);
      expect(phone.kept(`key.${VLAD.id}`)).toBeUndefined();
    });

    it('a clock that somebody has turned ahead costs nobody their work', async () => {
      server.reachable = false;
      const { outbox, session, clock } = await appOf(VLAD);
      await create(outbox);
      session.end();
      const start = Date.now();
      vi.spyOn(Date, 'now').mockReturnValue(start + 400 * DAY);
      clock.learn(new Date(start).toUTCString());
      await outbox.lookAfterOthers();

      expect([...phone.files.keys()].join()).toContain('/entry-');
    });
  });

  it('takes a hundred photos and not one more', async () => {
    server.reachable = false;
    const outbox = await openedBy(VLAD);
    for (let count = 0; count < 100; count++) {
      await photo(outbox);
    }

    await expect(photo(outbox)).rejects.toMatchObject({ error: { code: 'OUTBOX_FULL' } });
  });

  it('never sends what somebody else has left, and does not say what it is', async () => {
    server.reachable = false;
    const first = await appOf(VLAD);
    await create(first.outbox);
    await create(first.outbox);
    first.session.end();
    server.reachable = true;

    const other = await openedBy(IOANA);
    await eventually(() => {
      expect(other.others()).toBe(2);
    });
    await other.sendAll();
    expect(server.records.size).toBe(0);
    expect(other.entries()).toEqual([]);

    // Until Vlad is back, or Ioana needs the room.
    server.reachable = false;
    const back = await appOf(VLAD);
    expect(back.outbox.entries()).toHaveLength(2);
    back.session.end();
    await other.discardOthers();
    expect(other.others()).toBe(0);
    expect((await openedBy(VLAD)).entries()).toEqual([]);
  });

  it('sends the jobs of one car in their order, also when the server has failed at the first', async () => {
    const app = await appOf(VLAD);
    await app.goToCellar();
    await create(app.outbox, { mileageKm: 100_100 });
    await create(app.outbox, { mileageKm: 100_200 });
    let failures = 1;
    server.refuses = () => (failures-- > 0 ? { status: 500, code: 'INTERNAL_ERROR' } : undefined);
    app.comeBack();
    expect(await app.outbox.sendAll()).toBe(false);
    expect(server.records.size).toBe(0);

    expect(await app.outbox.sendAll()).toBe(true);
    expect([...server.records.values()].map(({ mileageKm }) => mileageKm)).toEqual([
      100_100, 100_200,
    ]);
  });

  /** Somebody deletes a few videos, and nobody opens the app again for that. */
  it('tries again by itself when the phone had no room to note that it is sending', async () => {
    const app = await appOf(VLAD);
    await app.goToCellar();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await create(app.outbox);
    phone.beforeWriting = () => Promise.reject(new Error('ENOSPC'));
    app.comeBack();
    // Whoever asks hears why, and nothing new can be saved.
    const isFull = { error: { code: 'PHONE_FULL' } };
    await expect(app.outbox.sendAll()).rejects.toMatchObject(isFull);
    await expect(create(app.outbox)).rejects.toMatchObject(isFull);
    await expect(photo(app.outbox)).rejects.toMatchObject(isFull);
    expect(app.outbox.entries()).toHaveLength(1);
    expect(server.records.size).toBe(0);
    phone.beforeWriting = () => Promise.resolve();

    await vi.advanceTimersByTimeAsync(60_000);
    await eventually(() => {
      expect(server.records.size).toBe(1);
    });
  });

  it('makes no second job when the phone has no room to note that the first has arrived', async () => {
    const { outbox } = await appOf(VLAD);
    phone.beforeWriting = (path) =>
      path.includes('/arrived.') ? Promise.reject(new Error('ENOSPC')) : Promise.resolve();
    const job = bodyOf(await create(outbox));
    expect(job.id).toMatch(/^waiting-/);
    expect(server.records.size).toBe(1);
    phone.beforeWriting = () => Promise.resolve();

    expect(await outbox.sendAll()).toBe(true);
    expect(server.records.size).toBe(1);
    expect(outbox.realId(job.id)).toBe('record-1');
  });

  it('renews the access before a photo, because a refusal on the way looks like a lost signal', async () => {
    const app = await appOf(VLAD);
    const renew = vi.spyOn(app.session, 'renew');
    await photo(app.outbox);
    expect(renew).not.toHaveBeenCalled();
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 14 * 60_000);
    await photo(app.outbox);

    expect(renew).toHaveBeenCalledOnce();
    expect(server.photos).toHaveLength(2);
  });

  it('waits longer each time, and tries at once when a signal is back', async () => {
    const app = await appOf(VLAD);
    const { outbox } = app;
    await app.goToCellar();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await create(outbox);
    const attempts = vi.fn();
    server.refuses = () => {
      attempts();
      return { status: 503, code: 'SERVICE_UNAVAILABLE' };
    };
    server.reachable = true;
    const sentTimes = (times: number) =>
      eventually(() => {
        expect(attempts).toHaveBeenCalledTimes(times);
      });
    await vi.advanceTimersByTimeAsync(4000);
    expect(attempts).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(2000);
    await sentTimes(1);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(attempts).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(6000);
    await sentTimes(2);
    outbox.wake();
    await sentTimes(3);
  });
});
