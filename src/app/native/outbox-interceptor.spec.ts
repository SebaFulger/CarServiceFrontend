import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { filter, firstValueFrom } from 'rxjs';
import { currentUser } from '../../testing/api';
import { eventually } from '../../testing/eventually';
import { FakePhone } from '../../testing/fake-phone';
import { FakeWorkServer } from '../../testing/fake-work-server';
import { APPOINTMENT, RECORD, VEHICLE } from '../../testing/records';
import { openWorkApp, WorkApp } from '../../testing/work-app';
import { ServiceRecord, ServiceRecordStatus } from '../core/api/models';
import { toProblem } from '../core/api/problem';
import { newRequestKey } from '../core/api/request-key';
import { Work, workOf } from '../core/api/work';
import { OUTBOX } from '../core/device/outbox';
import { goingOn } from '../features/service-records/job-draft';
import { KeptJob } from '../shared/kept-job/kept-job';
import { WaitingWork } from '../shared/waiting/waiting-work';

import { entryOf } from './waiting-work';

const phone = new FakePhone('ios');
const VLAD = { ...currentUser('MECHANIC'), id: 'user-vlad', email: 'vlad@atelier-nord.test' };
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

    const job = await firstValueFrom(records().get(id));
    expect(job).toMatchObject({ id: 'record-1' });
    await firstValueFrom(records().update(job, { ...NEW, mileageKm: 143000, version: 1 }, 'key-2'));
    expect(server.records.get('record-1')?.mileageKm).toBe(143000);
  });

  it('puts what waits into the lists, but only where it belongs', async () => {
    const old = server.add();
    const shown = await firstValueFrom(records().get(old.id));
    server.reachable = false;
    await create({ status: 'IN_PROGRESS' });
    await firstValueFrom(
      records().update(shown, { ...workOf(old), description: 'Ulei', version: 1 }, 'key-1'),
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

  describe('without a signal, in the lists of a phone', () => {
    const FOR_VLAD = { status: 'IN_PROGRESS', mechanicId: 'user-vlad' } as const;
    const textsOf = async (query: object) =>
      (await list(query)).items.map(({ description }) => description);

    async function goToCellarWith(...jobs: Partial<ServiceRecord>[]): Promise<ServiceRecord[]> {
      const kept = jobs.map((job, index) => server.add({ id: `job-${index}`, ...job }));
      server.jobsForPhones = () => kept;
      await app.follow();
      await app.goToCellar();
      return kept;
    }

    async function change(record: ServiceRecord, work: Partial<Work>): Promise<void> {
      const shown = await firstValueFrom(records().get(record.id));
      await firstValueFrom(
        records().update(shown, { ...workOf(shown), ...work, version: 1 }, newRequestKey()),
      );
    }

    it('a job is where its new state belongs, before the server has heard of it', async () => {
      const [first, , done] = await goToCellarWith(
        { status: 'IN_PROGRESS', serviceDate: '2026-12-01', description: 'Ambreiaj' },
        { status: 'IN_PROGRESS', serviceDate: '2026-12-02', description: 'Frâne' },
        { status: 'DONE', serviceDate: '2026-12-03', description: 'Ulei' },
      );
      await change(first, { status: 'DONE' });
      await change(done, { status: 'IN_PROGRESS' });

      expect(await textsOf(FOR_VLAD)).toEqual(['Ulei', 'Frâne']);
      expect(await list(FOR_VLAD)).toMatchObject({ totalItems: 2 });
      expect(await textsOf({ ...FOR_VLAD, status: 'DONE' })).toEqual(['Ambreiaj']);
      expect(await list({ ...FOR_VLAD, status: 'DONE' })).toMatchObject({ totalItems: 1 });
    });

    it('a job that a colleague gets is not among the own ones any more', async () => {
      const [job] = await goToCellarWith({ status: 'IN_PROGRESS' });
      await change(job, { mechanicId: 'user-dan' });

      expect(await list(FOR_VLAD)).toMatchObject({ items: [], totalItems: 0 });
      expect(await list({ ...FOR_VLAD, mechanicId: 'user-dan' })).toMatchObject({ totalItems: 1 });
    });

    it('a job that was begun here and is finished here is not open', async () => {
      await goToCellarWith();
      const { id } = await create({ status: 'IN_PROGRESS' });
      expect(await list(FOR_VLAD)).toMatchObject({ items: [{ id }], totalItems: 1 });
      await change({ ...RECORD, id }, { status: 'DONE' });

      expect(await list(FOR_VLAD)).toMatchObject({ items: [], totalItems: 0 });
    });

    it('nothing is missing that waits since before the app was opened, however quickly the page asks', async () => {
      server.appointments.set('appointment-1', APPOINTMENT);
      await goToCellarWith();
      const { id } = await create({ status: 'IN_PROGRESS', appointmentId: 'appointment-1' });
      app.kill();

      app = await openWorkApp(server);
      await app.session.restore();
      void app.follow();
      expect(app.outbox.entries()).toEqual([]);

      const [jobs, appointment] = await Promise.all([
        list(FOR_VLAD),
        firstValueFrom(app.appointments.get('appointment-1')),
      ]);
      expect(jobs).toMatchObject({ items: [{ id }] });
      expect(appointment).toMatchObject({ status: 'IN_SHOP', serviceRecordId: id });
    });
  });

  it('puts what waits into the calendar, and the page of the job opens from there', async () => {
    server.appointments.set('appointment-1', APPOINTMENT);
    server.appointments.set('appointment-2', { ...APPOINTMENT, id: 'appointment-2' });
    server.reachable = false;
    const { id } = await create({ status: 'IN_PROGRESS', appointmentId: 'appointment-1' });
    server.reachable = true;
    // The calendar is asked for before anything has been sent.
    server.refuses = ({ method }) =>
      method === 'GET' ? undefined : { status: 503, code: 'SERVICE_UNAVAILABLE' };

    const { appointments } = await firstValueFrom(
      app.appointments.calendar({ from: '2027-01-12', to: '2027-01-12' }),
    );
    expect(appointments).toMatchObject([
      { id: 'appointment-1', status: 'IN_SHOP', serviceRecordId: id },
      { id: 'appointment-2', status: 'CONFIRMED' },
    ]);
    expect(appointments[1]).not.toHaveProperty('serviceRecordId');
    expect(await firstValueFrom(app.appointments.get('appointment-1'))).toEqual(appointments[0]);
    expect(await firstValueFrom(records().get(id))).toMatchObject({ status: 'IN_PROGRESS' });
  });

  describe('when the form of a job that waits is open', () => {
    const save = async (from: ServiceRecord, work: Partial<Work>) => {
      const body = { ...workOf(from), ...work, version: from.version };
      const saving = firstValueFrom(records().update(from, body, newRequestKey()));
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
      records().update(shown, { ...workOf(shown), warrantyNote: '6 luni', version: 0 }, 'key'),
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
    expect(outbox().isGivenUp(id)).toBe(true);
    await expect(firstValueFrom(records().get(id))).rejects.toMatchObject({ status: 404 });
  });

  it('takes no job for given up that waits, or has arrived, or that nobody has looked for yet', async () => {
    await app.goToCellar();
    const { id } = await create();
    expect(outbox().isGivenUp(id)).toBe(false);
    app.comeBack();
    await outbox().sendAll();
    expect(outbox().isGivenUp(id)).toBe(false);
    expect(outbox().isGivenUp('record-1')).toBe(false);
    app.session.end();
    expect(outbox().isGivenUp('waiting-of-somebody')).toBe(false);
  });

  describe('lives with a server that is newer (ADR 0020)', () => {
    it('and gives back a status that it does not know untouched', async () => {
      const old = server.add({ status: 'ON_HOLD' as ServiceRecordStatus });
      const loaded = await firstValueFrom(records().get(old.id));
      server.changeByColleague(old.id, { mileageKm: 142900 });
      await firstValueFrom(
        records().update(loaded, { ...workOf(loaded), description: 'Ulei', version: 1 }, 'key-1'),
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

  it('knows what a form has shown, also when the job is loaded again while it is being saved', async () => {
    const shown = await firstValueFrom(records().get(server.add().id));
    const save = (mileageKm: number) =>
      firstValueFrom(
        records().update(
          shown,
          { ...workOf(shown), description: 'Discuri', mileageKm, version: 1 },
          newRequestKey(),
        ),
      );
    // While it is under way, another part of the page gets the job with what is being saved.
    server.delays = () => {
      server.delays = () => undefined;
      return firstValueFrom(records().get(shown.id)).then(() => undefined);
    };
    await expect(save(1)).rejects.toMatchObject({ error: { code: 'MILEAGE_CONFLICT' } });

    await save(143000);
    expect(server.records.get(shown.id)?.description).toBe('Discuri');
  });

  it('replaces no text of a colleague in silence when a form goes on after a restart', async () => {
    const { id } = server.add();
    const written = JSON.stringify(await firstValueFrom(records().get(id)));
    server.changeByColleague(id, { description: 'Scris de colegă', warrantyNote: '24 luni' });
    const shown = JSON.parse(written) as ServiceRecord;
    await firstValueFrom(
      records().update(shown, { ...workOf(shown), description: 'Discuri', version: 1 }, 'key'),
    );

    expect(server.records.get(id)).toMatchObject({
      description: 'Discuri',
      warrantyNote: '24 luni',
    });
    expect(outbox().replaced()).toMatchObject([{ recordId: id, text: 'Scris de colegă' }]);
  });

  it('sends a correction with new lines although a colleague has changed the lines', async () => {
    const { id } = server.add();
    const line = { kind: 'PART', description: 'Filtru', quantity: 1, unitPrice: 45 } as const;
    const seen = await firstValueFrom(records().get(id));
    server.reachable = false;
    await firstValueFrom(
      records().update(seen, { ...workOf(seen), mileageKm: 1, version: 1 }, newRequestKey()),
    );
    server.reachable = true;
    await outbox().sendAll();
    expect(outbox().entries()).toMatchObject([{ state: 'stopped' }]);
    server.changeByColleague(id, { lines: [{ ...line, description: 'Ulei' }] });

    const shown = await firstValueFrom(records().get(id));
    const lines = [...(workOf(shown).lines ?? []), line];
    await firstValueFrom(
      records().update(
        shown,
        { ...workOf(shown), mileageKm: 143500, lines, version: shown.version },
        newRequestKey(),
      ),
    );
    await outbox().sendAll();

    expect(outbox().entries()).toEqual([]);
    expect(server.records.get(id)).toMatchObject({
      mileageKm: 143500,
      lines: [{ description: 'Ulei' }, { description: 'Filtru' }],
    });
  });

  describe('when a form is refused, and its entry stays', () => {
    const LINE = { kind: 'PART', description: 'Filtru', quantity: 1, unitPrice: 45 } as const;
    const save = (shown: ServiceRecord, work: Partial<Work>) =>
      firstValueFrom(
        records().update(
          shown,
          { ...workOf(shown), ...work, version: shown.version },
          newRequestKey(),
        ),
      );

    /** A change waits, refused for its kilometres. */
    async function refusedChange(): Promise<ServiceRecord> {
      const { id } = server.add();
      const shown = await firstValueFrom(records().get(id));
      server.reachable = false;
      await save(shown, { mileageKm: 1 });
      server.reachable = true;
      await outbox().sendAll();
      return firstValueFrom(records().get(id));
    }

    const withPart = (job: ServiceRecord, mileageKm: number) => ({
      mileageKm,
      lines: [...(workOf(job).lines ?? []), LINE],
    });

    /** Another part and wrong kilometres are refused as well. Then the phone stops the app. */
    async function refusedAndStopped(): Promise<KeptJob> {
      const record = await refusedChange();
      await expect(save(record, withPart(record, 2))).rejects.toMatchObject({
        error: { code: 'MILEAGE_CONFLICT' },
      });
      const seen = outbox().seenOf(record);
      app.kill();
      app = await openWorkApp(server);
      await app.signIn(currentUser('MECHANIC'));
      const typed = { mileageKm: '2' };
      return structuredClone({ address: '', plate: '', record, seen, typed, lines: [] });
    }

    it('a part that is taken out again is not on the bill', async () => {
      const shown = await refusedChange();
      await expect(save(shown, withPart(shown, 2))).rejects.toBeDefined();
      await save(shown, { mileageKm: 143500 });
      await outbox().sendAll();
      expect(server.records.get(shown.id)?.lines).toHaveLength(RECORD.lines.length);
    });

    it('nor if the phone has stopped the app in between', async () => {
      const draft = await refusedAndStopped();
      const now = await firstValueFrom(records().get(draft.record?.id ?? ''));
      const lines = workOf(RECORD).lines;
      await save(goingOn(now, draft), { mileageKm: 143500, lines });
      await outbox().sendAll();
      expect(server.records.get(now.id)?.lines).toHaveLength(RECORD.lines.length);
    });

    it('a part is saved that the form still shows, although what was refused is given up by now', async () => {
      const draft = await refusedAndStopped();
      await outbox().giveUp(outbox().entries()[0].id);
      const now = await firstValueFrom(records().get(draft.record?.id ?? ''));
      await save(goingOn(now, draft), withPart(now, 143500));
      await outbox().sendAll();
      expect(outbox().entries()).toEqual([]);
      expect(server.records.get(now.id)?.lines).toMatchObject([...now.lines, LINE]);
    });

    it('nobody hears that somebody else has changed the job when nobody has', async () => {
      const draft = await refusedAndStopped();
      await outbox().giveUp(outbox().entries()[0].id);
      const now = await firstValueFrom(records().get(draft.record?.id ?? ''));
      await save(goingOn(now, draft), { mileageKm: 143500 });
      await outbox().sendAll();
      expect(server.records.get(now.id)?.mileageKm).toBe(143500);
      expect(outbox().replaced()).toEqual([]);
    });

    describe('and what waited has hidden what a colleague wrote', () => {
      const THEIRS = { ...LINE, description: 'Ulei' };

      /** Opened over a change that waits, typed into, stopped, and what waited is given up. */
      async function goOnAfterGivingUp(
        waits: Partial<Work>,
        typed: KeptJob['typed'],
        lines?: KeptJob['lines'],
      ): Promise<ServiceRecord> {
        const { id } = server.add();
        const first = await firstValueFrom(records().get(id));
        server.reachable = false;
        await save(first, { ...waits, mileageKm: 1 });
        server.reachable = true;
        await outbox().sendAll();
        server.changeByColleague(id, { description: 'Al colegei', lines: [THEIRS] });
        const record = await firstValueFrom(records().get(id));
        expect(record).toMatchObject(waits);
        expect(outbox().replaced()).toEqual([]);
        const seen = outbox().seenOf(record);
        const draft = structuredClone({ address: '', plate: '', record, seen, typed, lines });
        await outbox().giveUp(outbox().entries()[0].id);
        return goingOn(await firstValueFrom(records().get(id)), draft);
      }

      it('they hear of a text that they replace', async () => {
        const typed = { description: 'Al meu, mai lung' };
        const shown = await goOnAfterGivingUp({ description: 'Al meu' }, typed);
        await save(shown, typed);
        await outbox().sendAll();
        expect(server.records.get(shown.id)?.description).toBe('Al meu, mai lung');
        expect(outbox().replaced()).toMatchObject([{ field: 'description', text: 'Al colegei' }]);
      });

      it('they are asked about the lines', async () => {
        const shown = await goOnAfterGivingUp({ lines: [LINE] }, {}, []);
        await save(shown, { lines: [LINE, { ...LINE, description: 'Bujii' }] });
        await outbox().sendAll();
        expect(outbox().entries()).toMatchObject([{ state: 'stopped', lines: { mine: [{}, {}] } }]);
        expect(server.records.get(shown.id)?.lines).toMatchObject([{ description: 'Ulei' }]);
      });
    });

    it.each([
      ['at once', false],
      ['after a stop', true],
    ])(
      'nobody hears that a text was replaced which they have seen and continued %s',
      async (_, isStopped) => {
        const record = await refusedChange();
        const { id } = record;
        server.changeByColleague(id, { description: 'Al colegei' });
        const now = await firstValueFrom(records().get(id));
        const draft = { address: '', plate: '', record, typed: { mileageKm: '143500' } };
        const shown = isStopped ? goingOn(now, draft) : now;
        await save(shown, { mileageKm: 143500, description: 'Al colegei și al meu' });
        await outbox().sendAll();

        expect(server.records.get(id)?.description).toBe('Al colegei și al meu');
        expect(outbox().replaced()).toEqual([]);
      },
    );
  });

  it('tells nobody about the photos that somebody else has lost', async () => {
    app.unsentNote.write(['/service-records/of-ioana']);
    app.session.end();
    await app.signIn(VLAD);
    // The camera opens.
    app.unsentNote.expectPhoto('/service-records/of-vlad');
    const written = () =>
      [...phone.files.keys()].some((path) => path.includes('user-vlad/page-files'));
    await eventually(() => {
      expect(written()).toBe(true);
    });
    app.kill();

    app = await openWorkApp(server);
    await app.signIn(VLAD);
    await eventually(() => {
      expect(app.unsentNote.lostPages()).toEqual(['/service-records/of-vlad']);
    });
  });

  it('saves at the second try what a full phone could not keep', async () => {
    const job = server.add();
    const shown = await firstValueFrom(records().get(job.id));
    server.reachable = false;
    const save = (work: Partial<Work>) =>
      firstValueFrom(
        records().update(
          shown,
          { ...workOf(shown), ...work, version: shown.version },
          newRequestKey(),
        ),
      );
    // One change waits already, so there is something about this job in the queue.
    await save({ mileageKm: 143000 });
    const right = { mileageKm: 143000, description: 'Discuri față și plăcuțe', lines: [] };
    phone.beforeWriting = () => Promise.reject(new Error('ENOSPC'));
    await expect(save(right)).rejects.toMatchObject({ error: { code: 'PHONE_FULL' } });
    phone.beforeWriting = () => Promise.resolve();
    await save(right);

    server.reachable = true;
    expect(await outbox().sendAll()).toBe(true);
    expect(server.records.get(job.id)).toMatchObject(right);
  });

  it('drops no line of a colleague that a form could not show, because what waited was given up since', async () => {
    const { id } = server.add();
    const line = { kind: 'PART', description: 'Filtru', quantity: 1, unitPrice: 45 } as const;
    const save = async (shown: ServiceRecord, work: Partial<Work>) =>
      firstValueFrom(
        records().update(
          shown,
          { ...workOf(shown), ...work, version: shown.version },
          newRequestKey(),
        ),
      );
    const first = await firstValueFrom(records().get(id));
    server.changeByColleague(id, { lines: [{ ...line, description: 'Ulei' }] });
    await save(first, { lines: [line] });
    // It asks whose lines stay. A form shows those of the person, who gives them up on another page.
    const shown = await firstValueFrom(records().get(id));
    expect(shown.lines).toMatchObject([line]);
    await outbox().giveUp(outbox().entries()[0].id);
    await save(shown, { lines: [line, { ...line, description: 'Bujii' }] });

    expect(outbox().entries()).toMatchObject([{ state: 'stopped', lines: { mine: [{}, {}] } }]);
    expect(server.records.get(id)?.lines).toMatchObject([{ description: 'Ulei' }]);
  });

  it('gives the answer about a job to its own form, and not to that of a photo that was deleted', async () => {
    let arrive: () => void = () => undefined;
    server.delays = () => new Promise((resolve) => (arrive = resolve));
    const making = create();
    await eventually(() => {
      expect(outbox().waitingJobs()).toHaveLength(1);
    });
    const [{ shown: job }] = outbox().waitingJobs();
    void addPhoto(job.id);
    const photo = await eventually(async () => {
      const [first] = await outbox().photosFor(VEHICLE.id, job.id);
      expect(first).toBeDefined();
      return first;
    });
    expect(await outbox().giveUp(entryOf(photo.id))).toBe(true);
    server.delays = () => undefined;
    arrive();

    expect(await making).toMatchObject({ id: 'record-1' });
    expect(server.photos).toEqual([]);
  });

  it('does not take the refusal of what waits for that of a form that a full phone could not keep', async () => {
    server.loses = () => true;
    const { id } = await create({ mileageKm: 1 });
    const shown = await firstValueFrom(records().get(id));
    const work = {
      ...workOf(shown),
      mileageKm: 143000,
      description: 'Discuri și plăcuțe',
      version: 0,
    };
    phone.beforeWriting = () => Promise.reject(new Error('ENOSPC'));
    await expect(firstValueFrom(records().update(shown, work, 'key-1'))).rejects.toMatchObject({
      error: { code: 'PHONE_FULL' },
    });
    phone.beforeWriting = () => Promise.resolve();
    // Only now the answer about the job comes: too few kilometres.
    server.loses = () => false;
    await outbox().sendAll();
    await firstValueFrom(records().update(shown, work, 'key-1'));
    await outbox().sendAll();

    expect([...server.records.values()]).toMatchObject([
      { mileageKm: 143000, description: 'Discuri și plăcuțe' },
    ]);
  });

  it('tells the form about a refusal, as without a queue', async () => {
    server.refuses = () => ({ status: 409, code: 'MILEAGE_CONFLICT' });
    const refused: unknown = await create().catch((error: unknown) => error);

    expect(toProblem(refused).code).toBe('MILEAGE_CONFLICT');
    expect(outbox().entries()).toEqual([]);
  });
});
