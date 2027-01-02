import { filter, firstValueFrom } from 'rxjs';
import { currentUser } from '../../testing/api';
import { FakePhone } from '../../testing/fake-phone';
import { FakeWorkServer } from '../../testing/fake-work-server';
import { APPOINTMENT, VEHICLE } from '../../testing/records';
import { openWorkApp, WorkApp } from '../../testing/work-app';
import { CurrentUser, ServiceRecord } from '../core/api/models';
import { toProblem } from '../core/api/problem';
import { newRequestKey } from '../core/api/request-key';
import { sameLines, Work, workOf } from '../core/api/work';
import { Waiting } from '../core/device/outbox';
import { goingOn } from '../features/service-records/job-draft';
import { KeptJob } from '../shared/kept-job/kept-job';

const phone = new FakePhone('ios');

/**
 * How many days it tries. A longer run looks further, from another day on:
 * `QUEUE_DAYS=100000 QUEUE_FROM=20000 npm test -- --watch=false --include "src/app/native/outbox-model.spec.ts"`
 */
const { process } = globalThis as { process?: { env: Record<string, string | undefined> } };
const DAYS = Number(process?.env['QUEUE_DAYS'] ?? 20_000);
const FROM = Number(process?.env['QUEUE_FROM'] ?? 1);
const STEPS = 14;
const NO_ROOM = 'ENOSPC';
const DAY_MS = 24 * 60 * 60_000;

const PEOPLE: readonly CurrentUser[] = [
  { ...currentUser('MECHANIC'), id: 'user-vlad', email: 'vlad@atelier-nord.test' },
  { ...currentUser('MECHANIC'), id: 'user-dan', email: 'dan@atelier-nord.test' },
];

/**
 * What became of something that a person has written. Every text is there once in the whole model.
 *
 * - `typed`: nobody was told that it is saved.
 * - `saved`: it has to be on the server, once, or wait where the person can see it.
 * - `taken back`: the person has written something else instead, before it went anywhere.
 * - `given up`: by the person, or together with a job that somebody has deleted.
 */
type Fate = 'typed' | 'saved' | 'taken back' | 'given up';

interface Text {
  readonly by: string;
  /** The number of the job, which stands in the text itself. */
  readonly job: string;
  /** A tick for a type of work has a text too, in place of its id. */
  readonly kind: 'description' | 'line' | 'type' | 'photo';
  fate: Fate;
}

/** A form on the screen. */
interface Form {
  /** Left out for a new job. */
  readonly record?: ServiceRecord;
  readonly job: string;
  work: Work;
  /** From which it was begun. */
  readonly appointmentId?: string;
  /** The fields that somebody has typed into, whatever stands there by now. */
  readonly typed: Set<keyof Work>;
  /** What it has added in vain, or not sent yet. */
  refused: string[];
  /** Of what it has sent last. The same once more has the same one. */
  key: string;
  /** The phone had no room for it, and said so. */
  wasFull: boolean;
  /** Its button turns, so nobody can press it again. */
  isBusy: boolean;
}

/** What the phone has written down of a form when it stopped the app. */
interface Draft {
  readonly by: string;
  readonly form: Form & { readonly record: ServiceRecord };
  readonly kept: KeptJob;
}

/** What the page offers to send again as it is. */
const REPEATABLE: readonly string[] = ['MAYBE_SENT', 'UNEXPECTED'];

/** Always the same days, so that one that fails can be looked at again. */
function dice(seed: number): () => number {
  let state = (seed * 7919) % 2_147_483_648;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state / 2_147_483_648;
  };
}

/** Lets everything happen that does not wait for a clock or for an answer that is held back. */
const channel = new MessageChannel();
const turn = () =>
  new Promise<void>((resolve) => {
    channel.port1.onmessage = () => {
      resolve();
    };
    channel.port2.postMessage('');
  });

/** What the app does with the files on a phone. */
interface AppFiles {
  /** The phone stops the app after so many more, and then nothing of the app goes on. */
  stopAfter: number;
  isDead: boolean;
  readonly of: (userId: string) => Promise<object>;
  readonly delete: (userId: string) => Promise<void>;
}

/** The files of a phone, in place of the encrypted ones. They stay when the app is stopped. */
class Disk {
  private readonly people = new Map<string, Map<string, Blob>>();
  /** Nothing new can be written. Deleting still works. */
  isFull = false;

  open(): AppFiles {
    const opened = new Map<string, object>();
    const step = async (change: () => void) => {
      if (app.stopAfter-- <= 0) {
        app.isDead = true;
        await new Promise(() => undefined);
      }
      change();
    };
    const app: AppFiles = {
      stopAfter: Infinity,
      isDead: false,
      of: async (userId) => {
        await Promise.resolve();
        const files = this.people.get(userId) ?? new Map<string, Blob>();
        this.people.set(userId, files);
        const folder = opened.get(userId) ?? {
          names: () => [...files.keys()],
          read: async (name: string) => files.get(name)?.arrayBuffer(),
          write: (name: string, content: Blob) =>
            this.isFull
              ? Promise.reject(new Error(NO_ROOM))
              : step(() => {
                  files.set(name, content);
                }),
          delete: (name: string) =>
            step(() => {
              files.delete(name);
            }),
          isUnfinished: () => false,
        };
        opened.set(userId, folder);
        return folder;
      },
      delete: (userId) =>
        step(() => {
          opened.delete(userId);
          this.people.delete(userId);
        }),
    };
    return app;
  }

  hasWorkOf(userId: string): boolean {
    return [...(this.people.get(userId)?.keys() ?? [])].some((name) => name.startsWith('entry-'));
  }
}

/** One day of a phone that several people use, with everything that can go wrong. */
class Day {
  private readonly roll: () => number;
  private readonly server = new FakeWorkServer();
  private readonly disk = new Disk();
  private files = this.disk.open();
  private app!: WorkApp;
  private readonly texts = new Map<string, Text>();
  /** Texts that somebody was told of, because others have taken their place. */
  private readonly told = new Set<string>();
  /** Jobs that were given up and written once more, after others. Their number does not say when. */
  private readonly madeAgain = new Set<string>();
  /** Somebody has said that these stay, also those of a colleague that were off the bill by then. */
  private readonly keptLines = new Set<string>();
  /** The appointments from which jobs were begun, by the numbers of the jobs. */
  private readonly begunFrom = new Map<string, string>();
  private readonly held: (() => void)[] = [];
  private readonly wrong: string[] = [];
  /** Whatever has stopped at some time. The next jobs of the car went on meanwhile. */
  private readonly stopped = new Set<string>();
  private jobs = 0;
  private form?: Form;
  private draft?: Draft;
  readonly story: string[] = [];

  constructor(day: number) {
    this.roll = dice(day);
    // What the app reports about itself.
    vi.spyOn(console, 'error').mockImplementation((_: string, error: unknown) => {
      if (!String(error).includes(NO_ROOM)) {
        this.wrong.push(String(error));
      }
    });
  }

  async live(): Promise<string[]> {
    vi.setSystemTime(Date.parse('2026-12-30T08:00:00Z'));
    phone.reset();
    this.watchServer();
    // Everybody has one for each of the two cars, and the calendar says which car is not known yet.
    for (const id of PEOPLE.flatMap((person) => CARS.map((car) => planOf(person.id, car)))) {
      this.server.appointments.set(id, { ...APPOINTMENT, id, vehicle: undefined });
    }
    await this.start();
    for (let step = 0; step < STEPS; step++) {
      await this.doSomething();
      await this.look();
    }
    await this.finish();
    this.app.kill();
    return this.wrong;
  }

  private chance(probability: number): boolean {
    return this.roll() < probability;
  }

  private pickWaiting(): Waiting | undefined {
    const entries = this.app.outbox.entries();
    return entries.length === 0 ? undefined : this.pick(entries);
  }

  private pick<Item>(items: readonly Item[]): Item {
    return items[Math.floor(this.roll() * items.length)];
  }

  /** As the page of a job, and the audit log, would show it. */
  private watchServer(): void {
    const isByAuthor = (text: string, who: string) => {
      const author = this.texts.get(text)?.by;
      if (author !== undefined && author !== who && !this.keptLines.has(text)) {
        this.wrong.push(`${text} of ${author} was sent as ${who}`);
      }
    };
    this.server.odometers = new Map();
    this.server.changed = (before, after, who) => {
      if (before === undefined && who === this.me()) {
        this.expectInOrder(after);
      }
      const old = before === undefined ? [] : textsOf(before);
      textsOf(after)
        .filter((text) => !old.includes(text))
        .forEach((text) => {
          isByAuthor(text, who);
        });
    };
    this.server.added = ({ fileName }, who) => {
      isByAuthor(fileName, who);
    };
    this.server.jobsForPhones = () => [...this.server.records.values()];
  }

  /** The kilometres of one car only fit in the order in which its jobs were written. */
  private expectInOrder({ description }: ServiceRecord): void {
    const jobOf = (text: string) => wordsOf(text)[0].split('@')[1];
    const numberOf = (text: string) => Number(jobOf(text).slice('job'.length));
    const arrived = numberOf(description);
    if (this.madeAgain.has(jobOf(description))) {
      return;
    }
    for (const { id, kind, state, text } of this.app.outbox.entries()) {
      const isEarlier =
        numberOf(text) < arrived &&
        !this.madeAgain.has(jobOf(text)) &&
        carOf(text) === carOf(description);
      if (kind === 'new' && state !== 'stopped' && !this.stopped.has(id) && isEarlier) {
        this.wrong.push(`${description} has overtaken ${text}`);
      }
    }
  }

  private async start(): Promise<void> {
    this.files = this.disk.open();
    this.app = await openWorkApp(this.server, this.files);
    this.form = undefined;
    this.app.outbox.sent.subscribe(() => undefined);
    void this.app.session.restore();
    await turn();
    if (this.app.session.user() === undefined) {
      await this.signIn(this.pick(PEOPLE));
    } else {
      void this.app.follow();
      await turn();
    }
  }

  private async openAgain(): Promise<void> {
    if (this.files.isDead) {
      this.story.push('the phone has stopped the app');
      // What was being saved is with the queue, and no form offers it again.
      if (this.form?.record !== undefined && !this.form.isBusy) {
        this.writeDown(this.form, this.form.record);
      }
      this.app.kill();
      await this.start();
    }
  }

  /** As `JobDraft` does it. */
  private writeDown(form: Form, record: ServiceRecord): void {
    const { work, typed } = form;
    if (typed.size === 0) {
      return;
    }
    this.draft = structuredClone({
      by: this.me(),
      form: { ...form, record, refused: [...form.refused] },
      kept: {
        address: '',
        plate: '',
        record,
        seen: this.app.outbox.seenOf(record),
        typed: {
          ...(typed.has('description') && { description: work.description }),
          ...(typed.has('mileageKm') && { mileageKm: work.mileageKm }),
        },
        lines: typed.has('lines') ? [] : undefined,
        appointmentId: this.app.outbox.appointmentOf(record.id),
      },
    });
  }

  /** The person has done other things meanwhile, maybe with the same job. */
  private async goOn(): Promise<void> {
    const { draft } = this;
    if (draft?.by !== this.me()) {
      return;
    }
    if (this.app.outbox.isGivenUp(draft.form.record.id)) {
      this.story.push('  as a new job');
      this.madeAgain.add(draft.form.job);
      this.draft = undefined;
      const { appointmentId } = draft.kept;
      this.form = { ...draft.form, record: undefined, appointmentId };
      return;
    }
    if (!(await this.openForm(draft.form.record.id))) {
      return;
    }
    const now = this.form?.record;
    if (now === undefined) {
      return;
    }
    this.draft = undefined;
    const { form, kept } = draft;
    const record = goingOn(now, kept);
    const lines = kept.lines === undefined ? workOf(record).lines : form.work.lines;
    // The form writes down what was ticked, and not what is ticked now.
    const { jobTemplateIds: shown = [] } = workOf(form.record);
    const ticked = typesOf(form.work).filter((type) => !shown.includes(type));
    const jobTemplateIds = [...new Set([...typesOf(workOf(record)), ...ticked])];
    this.form = {
      ...form,
      record,
      work: { ...workOf(record), ...kept.typed, lines, jobTemplateIds },
    };
  }

  private async signIn(user: CurrentUser): Promise<void> {
    this.story.push(`${user.id} signs in`);
    void this.app.signIn(user);
    await turn();
    await turn();
  }

  /** The person reads what is on the screen. */
  private async look(): Promise<void> {
    if (this.chance(0.7)) {
      await turn();
    }
    await this.openAgain();
    if (this.app.session.status() === 'anonymous') {
      this.form = undefined;
      await turn();
      await this.signIn(this.pick(PEOPLE));
    }
    this.readNotes();
  }

  private readNotes(): void {
    for (const { text } of this.app.outbox.replaced()) {
      for (const word of wordsOf(text)) {
        this.told.add(word);
      }
    }
  }

  private noteStopped(): void {
    for (const { id, state } of this.app.outbox.entries()) {
      if (state === 'stopped') {
        this.stopped.add(id);
      }
    }
  }

  private async doSomething(): Promise<void> {
    this.noteStopped();
    const steps: [number, string, () => void | Promise<void>][] = [
      [5, 'writes a new job', () => this.writeNewJob()],
      [5, 'opens a job', () => this.openJob()],
      [this.draft?.by === this.me() ? 20 : 0, 'goes on with a form from before', () => this.goOn()],
      [7, 'writes on', () => this.writeOn()],
      [
        2,
        'closes the form',
        () => {
          this.form = undefined;
        },
      ],
      [2, 'adds a photo', () => this.addPhoto()],
      [1, 'opens the camera', () => this.openCamera()],
      [4, 'decides', () => this.decide(this.pickWaiting())],
      [
        5,
        'signal',
        () => {
          this.changeSignal();
        },
      ],
      [
        2,
        'comes to the front',
        () => {
          this.app.outbox.wake();
        },
      ],
      [2, 'answers come', () => this.release()],
      [2, 'time goes by', () => this.wait(this.pick([10_000, 60_000, 600_000]))],
      [
        3,
        'a colleague',
        () => {
          this.disturb();
        },
      ],
      [
        2,
        'the app is stopped soon',
        () => {
          this.files.stopAfter = Math.floor(this.roll() * 6);
        },
      ],
      [4, 'no room', () => void (this.disk.isFull = !this.disk.isFull)],
      [
        3,
        'leaves the form for another app, and the phone stops this one',
        async () => {
          if (this.form === undefined) {
            await this.openJob();
          }
          this.typeOn();
          this.files.isDead ||= this.form !== undefined;
        },
      ],
      [
        1,
        'the session ends on the server',
        () => {
          this.server.endSessionsOf(this.me());
        },
      ],
      [
        1,
        'takes the password',
        () => {
          this.app.session.end();
        },
      ],
      [1, 'signs out', () => this.signOut()],
      [
        0.3,
        'a month goes by',
        async () => {
          // Nothing is on its way for so long.
          await this.release();
          await this.wait(29 * DAY_MS);
        },
      ],
    ];
    let ticket = this.roll() * steps.reduce((sum, [weight]) => sum + weight, 0);
    const [, name, act] = steps.find(([weight]) => (ticket -= weight) < 0) ?? steps[0];
    this.story.push(name);
    await act();
  }

  private me(): string {
    return this.app.session.user()?.id ?? '';
  }

  // What a person does

  private newText(kind: Text['kind'], job: string): string {
    const text = `${kind}-${String(this.texts.size + 1)}@${job}`;
    this.texts.set(text, { by: this.me(), job, kind, fate: 'typed' });
    this.story.push(`  ${text}`);
    return text;
  }

  /** In the form that is open, or in that of a job from before. */
  private async writeOn(): Promise<void> {
    if (this.form === undefined) {
      await this.openJob();
    }
    await (this.form === undefined ? this.writeNewJob() : this.save());
  }

  /** Only one that nobody has begun yet offers that. */
  private async findPlan(job: string): Promise<string | undefined> {
    const id = planOf(this.me(), carOf(job));
    let isFree = false as boolean;
    firstValueFrom(this.app.appointments.get(id)).then(
      ({ serviceRecordId }) => (isFree = serviceRecordId === undefined),
      () => undefined,
    );
    await turn();
    return isFree ? id : undefined;
  }

  private async writeNewJob(): Promise<void> {
    const job = `job${String(++this.jobs)}`;
    const appointmentId = this.chance(0.7) ? await this.findPlan(job) : undefined;
    if (appointmentId !== undefined) {
      this.story.push(`  ${job} from ${appointmentId}`);
      this.begunFrom.set(job, appointmentId);
    }
    const work: Work = {
      mechanicId: this.me(),
      serviceDate: '2026-12-30',
      mileageKm: 143_000,
      description: '',
      status: 'DONE',
      lines: [],
    };
    this.form = {
      work,
      job,
      appointmentId,
      typed: new Set(),
      refused: [],
      key: '',
      wasFull: false,
      isBusy: false,
    };
    await this.save();
  }

  /** One of their own, so that nobody else has written into its description. */
  private async openJob(): Promise<void> {
    const mine = [...this.server.records.values()].filter(
      ({ description, status }) => this.isMine(description) && status !== 'INVOICED',
    );
    const waiting = this.app.outbox
      .entries()
      .flatMap(({ kind, recordId }) =>
        kind === 'photo' || recordId === undefined ? [] : [recordId],
      );
    const ids = [...mine.map(({ id }) => id), ...waiting];
    if (ids.length > 0) {
      await this.openForm(this.pick(ids));
    }
  }

  private async openForm(id: string): Promise<boolean> {
    this.form = undefined;
    let record: ServiceRecord | undefined;
    firstValueFrom(this.app.records.get(id)).then(
      (loaded) => (record = loaded),
      () => undefined,
    );
    await turn();
    if (record !== undefined && record.status !== 'INVOICED') {
      const [job] = wordsOf(record.description).map((text) => text.split('@')[1]);
      this.form = {
        record,
        work: workOf(record),
        job,
        typed: new Set(),
        refused: [],
        key: '',
        wasFull: false,
        isBusy: false,
      };
    }
    return this.form !== undefined;
  }

  /** Nearly always something new, sometimes with kilometres that the server does not take. */
  private async save(isRight = this.chance(0.6)): Promise<void> {
    const { form } = this;
    if (form === undefined || form.isBusy || this.app.session.user() === undefined) {
      return;
    }
    if ((form.wasFull && !this.disk.isFull) || (form.refused.length > 0 && this.chance(0.3))) {
      this.story.push('  presses the button again');
      await this.send(form);
      return;
    }
    let { description, lines = [], jobTemplateIds = [] } = form.work;
    const before = lines;
    const isReplaced = form.refused.length > 0 && this.chance(0.5);
    if (isReplaced) {
      // Something else instead of what the server did not take.
      description = wordsOf(description)
        .filter((text) => !form.refused.includes(text))
        .join(' ');
      lines = lines.filter(({ description }) => !form.refused.includes(description));
      jobTemplateIds = jobTemplateIds.filter((type) => !form.refused.includes(type));
    }
    const added = [this.newText('description', form.job)];
    description = `${description} ${added[0]}`.trim();
    if (this.chance(0.3)) {
      added.push(this.newText('line', form.job));
      lines = [...lines, { kind: 'PART', description: added[1], quantity: 1, unitPrice: 45 }];
    }
    if (this.chance(0.3)) {
      const type = this.newText('type', form.job);
      added.push(type);
      jobTemplateIds = [...jobTemplateIds, type];
    }
    form.work = {
      ...form.work,
      description,
      lines,
      jobTemplateIds,
      mileageKm: isRight ? 143_000 + this.texts.size : 1 + (this.texts.size % 900),
    };
    form.typed.add('description').add('mileageKm');
    if (!sameLines(lines, before)) {
      form.typed.add('lines');
    }
    form.key = newRequestKey();
    await this.send(form, added, isReplaced);
  }

  /** Without pressing the button. */
  private typeOn(): void {
    const { form } = this;
    if (form !== undefined && !form.isBusy && this.chance(0.7)) {
      const text = this.newText('description', form.job);
      form.work = { ...form.work, description: `${form.work.description} ${text}`.trim() };
      form.typed.add('description');
      form.refused.push(text);
      form.key = newRequestKey();
    }
  }

  private async send(form: Form, added: string[] = [], isReplaced = false): Promise<void> {
    const { records } = this.app;
    const { record, work, key, appointmentId } = form;
    const again = this.insistOn(form.work);
    form.isBusy = true;
    const saving = firstValueFrom(
      record === undefined
        ? records.create({ ...work, vehicleId: carOf(form.job), appointmentId }, key)
        : records.update(record, { ...work, version: record.version }, key),
    );
    const isOver = () => !form.isBusy;
    saving.then(
      () => {
        form.isBusy = false;
        form.refused.forEach((text) => {
          this.setFate(text, isReplaced ? 'taken back' : 'saved');
        });
        added.forEach((text) => {
          this.setFate(text, 'saved');
        });
        again.forEach((text) => {
          this.setFate(text, 'saved');
        });
        if (this.form === form) {
          this.form = undefined;
        }
      },
      (error: unknown) => {
        form.isBusy = false;
        form.wasFull = toProblem(error).code === 'PHONE_FULL';
        form.refused = [...(isReplaced ? [] : form.refused), ...added];
      },
    );
    await this.untilOver(isOver);
  }

  private async addPhoto(): Promise<void> {
    await this.openJob();
    const { form, app } = this;
    this.form = undefined;
    if (form?.record === undefined || app.session.user() === undefined) {
      return;
    }
    const fileName = this.newText('photo', form.job);
    const adding = firstValueFrom(
      app.files
        .add(
          { vehicleId: carOf(form.job), serviceRecordId: form.record.id, kind: 'BEFORE', fileName },
          new Blob(['x'], { type: 'image/jpeg' }),
          newRequestKey(),
        )
        .pipe(filter((event) => 'body' in event)),
    );
    let isOver = false;
    adding.then(
      () => {
        isOver = true;
        this.setFate(fileName, 'saved');
      },
      () => (isOver = true),
    );
    await this.untilOver(() => isOver);
  }

  /** Some phones stop the app behind it. Then the person has to hear that the photo is lost, and where. */
  private async openCamera(): Promise<void> {
    await this.openJob();
    const id = this.form?.record?.id;
    if (id === undefined) {
      return;
    }
    const me = this.me();
    const page = `/service-records/${id}`;
    this.app.unsentNote.expectPhoto(page);
    await turn();
    if (this.files.isDead || this.disk.isFull || this.chance(0.5)) {
      this.app.unsentNote.expectPhoto();
      return;
    }
    this.files.isDead = true;
    await this.openAgain();
    await turn();
    const isTold = this.app.unsentNote.lostPages().includes(page);
    if (isTold !== (this.me() === me)) {
      this.wrong.push(`${this.me()} ${isTold ? 'hears' : 'does not hear'} of a photo of ${me}`);
    }
    this.app.unsentNote.dismiss(page);
  }

  /** The person looks at the button that turns, unless something happens to the phone. */
  private async untilOver(isOver: () => boolean): Promise<void> {
    if (this.chance(0.25)) {
      // It happens right now, in the middle of it.
      for (let count = Math.floor(this.roll() * 60); count > 0; count--) {
        await Promise.resolve();
      }
      return;
    }
    await turn();
    if (!isOver() && this.chance(0.5)) {
      await this.release();
    }
    const isStillLooking = () =>
      !isOver() && !this.files.isDead && this.app.session.status() === 'authenticated';
    if (isStillLooking()) {
      await this.wait(10_000);
      if (isStillLooking()) {
        this.wrong.push('a form waits for ever');
      }
    }
  }

  /** What the page about everything that waits offers. In the evening the person wants to be done with it. */
  private async decide(entry: Waiting | undefined, isEvening = false): Promise<void> {
    if (entry === undefined) {
      return;
    }
    this.noteStopped();
    // It is on another page.
    this.form = undefined;
    const { outbox } = this.app;
    const { id, state, editable, problem, recordId = '', lines, text } = entry;
    const code = problem?.code ?? '';
    this.story.push(`  about ${text}: ${state} ${code}`);
    if (lines !== undefined && this.chance(0.8)) {
      this.chooseLines(id, lines);
    } else if (code === 'MILEAGE_CONFLICT' && this.chance(0.7) && (await this.openForm(recordId))) {
      await this.save(isEvening || this.chance(0.6));
    } else if (REPEATABLE.includes(code) && this.chance(0.7) && !this.isThere(text)) {
      outbox.retry(id);
    } else if (state === 'stopped' || (state === 'queued' && editable)) {
      this.giveUp(entry);
      void outbox.giveUp(id);
    }
    await turn();
  }

  private chooseLines(id: string, { mine, theirs }: NonNullable<Waiting['lines']>): void {
    const whose = this.chance(0.5) ? 'mine' : 'theirs';
    const [stay, go] = (whose === 'mine' ? [mine, theirs] : [theirs, mine]).map((lines) =>
      lines.map(({ description }) => description),
    );
    for (const text of stay) {
      this.keptLines.add(text);
    }
    for (const text of go.filter((text) => !stay.includes(text))) {
      this.setFate(text, 'given up');
    }
    void this.app.outbox.chooseLines(id, whose);
  }

  /** What the server has stays there. */
  private giveUp({ kind, text }: Waiting): void {
    const words = wordsOf(text);
    const job = words[0].split('@')[1];
    for (const [name, about] of this.texts) {
      const isPart =
        about.job === job &&
        (kind === 'new' || (kind === 'change' && ['line', 'type'].includes(about.kind)));
      if ((words.includes(name) || isPart) && about.by === this.me() && !this.isThere(name)) {
        this.setFate(name, 'given up');
      }
    }
  }

  private async signOut(): Promise<void> {
    if (this.app.session.user() === undefined) {
      return;
    }
    const me = this.me();
    const left = vi.fn();
    void this.app.session.signOut().then(left);
    // They have said yes to losing what was not sent.
    for (const [text, { by }] of this.texts) {
      if (by === me && !this.isThere(text)) {
        this.setFate(text, 'given up');
      }
    }
    await turn();
    if (left.mock.calls.length === 0 && !this.files.isDead) {
      this.wrong.push('signing out takes for ever');
    }
  }

  // What happens to them

  private changeSignal(): void {
    const { server, app } = this;
    server.reachable = this.chance(0.65);
    const [losing, refusing, holding] = [0, 0, 0].map(() => (this.chance(0.4) ? 0.4 : 0));
    server.loses = () => this.chance(losing);
    const takesNoPhotos = this.chance(0.3);
    server.refuses = ({ url }) =>
      takesNoPhotos && url.includes('/uploads/')
        ? { status: 503, code: 'UPLOADS_UNAVAILABLE' }
        : this.chance(refusing)
          ? this.pick([
              { status: 500, code: 'INTERNAL_ERROR' },
              { status: 429, code: 'RATE_LIMITED', retryAfterSeconds: 60 },
              { status: 503 },
              { status: 403 },
            ])
          : undefined;
    server.delays = () =>
      this.chance(holding) ? new Promise((resolve) => this.held.push(resolve)) : undefined;
    if (server.reachable) {
      app.copy.heard();
      app.outbox.wake();
    } else if (this.chance(0.7)) {
      void app.copy.unheard(true);
    }
  }

  private async release(): Promise<void> {
    this.held.splice(0).forEach((go) => {
      go();
    });
    await turn();
  }

  private async wait(time: number): Promise<void> {
    vi.setSystemTime(Date.now() + time);
    vi.advanceTimersByTime(Math.min(time, 600_000));
    await turn();
  }

  private disturb(): void {
    const { records } = this.server;
    if (records.size === 0) {
      return;
    }
    const record = this.pick([...records.values()]);
    const { id, lines, mileageKm, description } = record;
    const what = this.roll();
    if (what < 0.25) {
      const job = wordsOf(description)[0].split('@')[1];
      const text = `line-${String(this.texts.size + 1)}@${job}`;
      this.texts.set(text, { by: 'browser', job, kind: 'line', fate: 'saved' });
      this.story.push(`  adds ${text}`);
      const line = { kind: 'PART', description: text, quantity: 1, unitPrice: 45 } as const;
      this.server.changeByColleague(id, {
        lines: [...(workOf(record).lines ?? []), line],
      });
    } else if (what < 0.4) {
      const job = wordsOf(description)[0].split('@')[1];
      const text = `type-${String(this.texts.size + 1)}@${job}`;
      this.texts.set(text, { by: 'browser', job, kind: 'type', fate: 'saved' });
      this.story.push(`  ticks ${text}`);
      this.server.changeByColleague(id, {
        jobTemplateIds: [...typesOf(workOf(record)), text],
      });
    } else if (what < 0.8) {
      this.server.changeByColleague(id, {
        mileageKm: mileageKm + 1,
        warrantyNote: `${String(lines.length)} luni`,
      });
    } else if (what < 0.9) {
      this.story.push(`  sends the invoice for ${id}`);
      this.server.changeByColleague(id, { status: 'INVOICED' });
    } else {
      this.story.push(`  deletes ${id}`);
      const job = wordsOf(description)[0].split('@')[1];
      for (const [text, about] of this.texts) {
        if (about.job === job) {
          this.setFate(text, 'given up');
        }
      }
      this.server.delete(id);
    }
  }

  /** In the evening everybody is upstairs, has a signal, and looks at what still needs them. */
  private async finish(): Promise<void> {
    this.story.push('evening');
    const { server } = this;
    server.reachable = true;
    server.loses = () => false;
    server.refuses = () => undefined;
    server.delays = () => undefined;
    this.files.stopAfter = Infinity;
    this.disk.isFull = false;
    this.form = undefined;
    await this.release();
    await this.wait(10_000);
    await this.openAgain();
    const [first, second] = PEOPLE[0].id === this.me() ? PEOPLE : [PEOPLE[1], PEOPLE[0]];
    await this.empty(first);
    if (this.disk.hasWorkOf(second.id)) {
      this.app.session.end();
      await turn();
      await this.empty(second);
    }
    for (const [text, { fate }] of this.texts) {
      const count = this.countOnServer(text);
      const isRight =
        fate === 'saved'
          ? count === 1 || (count === 0 && this.told.has(text))
          : count <= (fate === 'taken back' ? 0 : 1);
      if (!isRight) {
        this.wrong.push(`${text}, which was ${fate}, is on the server ${String(count)} times`);
      }
    }
    this.checkPlans();
  }

  /** Each job still belongs to its appointment, and nobody was led to begin one twice. */
  private checkPlans(): void {
    const begun = new Set<string>();
    for (const { id, description } of this.server.records.values()) {
      const job = wordsOf(description)[0].split('@')[1];
      const plan = this.server.begunFrom.get(id);
      if (plan !== this.begunFrom.get(job)) {
        this.wrong.push(`${job} of ${String(this.begunFrom.get(job))} came as ${String(plan)}`);
      }
      if (plan !== undefined && begun.has(plan) && !this.madeAgain.has(job)) {
        this.wrong.push(`${plan} was begun again as ${job}`);
      }
      begun.add(plan ?? '');
    }
  }

  private async empty(user: CurrentUser): Promise<void> {
    const { outbox, copy } = this.app;
    for (let round = 0; round < 12; round++) {
      if (this.me() !== user.id) {
        // Maybe again, because the server has ended the session.
        await this.signIn(user);
      }
      copy.heard();
      let isEmpty: boolean | undefined;
      void outbox.sendAll().then((answer) => (isEmpty = answer));
      await turn();
      await turn();
      if (isEmpty === undefined) {
        this.wrong.push(`sending for ${user.id} never ends`);
        return;
      }
      this.readNotes();
      if (isEmpty) {
        return;
      }
      if (this.me() !== user.id) {
        continue;
      }
      const stopped = outbox.entries().find(({ state }) => state === 'stopped');
      if (stopped === undefined) {
        break;
      }
      await this.decide(stopped, true);
    }
    const left = outbox.entries().map(({ kind, state, text }) => `${kind} ${state} "${text}"`);
    this.wrong.push(`${user.id} cannot get rid of: ${left.join(', ')}`);
  }

  // What the model knows

  private isMine(description: string): boolean {
    return this.texts.get(wordsOf(description)[0])?.by === this.me();
  }

  private isThere(text: string): boolean {
    return wordsOf(text).every((word) => this.countOnServer(word) > 0);
  }

  private countOnServer(text: string): number {
    const { records, photos } = this.server;
    return [
      ...[...records.values()].flatMap(textsOf),
      ...photos.map(({ fileName }) => fileName),
    ].filter((other) => other === text).length;
  }

  /** What was given up on another page still stood in this form, so whoever saves that wants it after all. */
  private insistOn(work: Work): string[] {
    const { description, lines = [] } = work;
    const texts = [
      ...wordsOf(description),
      ...lines.map((line) => line.description),
      ...typesOf(work),
    ];
    return texts.filter((text) => {
      const about = this.texts.get(text);
      const isWantedAgain = about?.by === this.me() && about.fate === 'given up';
      if (isWantedAgain) {
        about.fate = 'typed';
      }
      return isWantedAgain;
    });
  }

  /** What was given up stays so, whatever happens to it later. */
  private setFate(text: string, fate: Fate): void {
    const about = this.texts.get(text);
    if (about !== undefined && about.fate !== 'given up' && about.fate !== 'taken back') {
      about.fate = fate;
    }
  }
}

/** Two cars, because the jobs of one keep their order. */
const CARS = [VEHICLE.id, 'vehicle-golf'] as const;
const carOf = (text: string) => CARS[/job\d*[02468]\b/.test(text) ? 0 : 1];

const planOf = (userId: string, car: string) => `plan-${userId}-${car}`;

const wordsOf = (text: string) => text.split(' ').filter((word) => word !== '');

const typesOf = ({ jobTemplateIds = [] }: Work) => jobTemplateIds;

function textsOf({ description, lines, jobTemplates }: ServiceRecord): string[] {
  return [
    ...wordsOf(description),
    ...lines.map((line) => line.description),
    ...jobTemplates.map(({ id }) => id),
  ];
}

/**
 * Days made of random steps, played against the real queue, copy, session and interceptors. Whatever the order: every
 * text that somebody has saved is on the server once and under their name, or waits where they can see it and go on with
 * it, or was given up by them.
 */
describe('any order of things', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    Object.assign(URL, { createObjectURL: () => 'blob:photo', revokeObjectURL: () => undefined });
  });

  afterEach(() => {
    vi.useRealTimers();
    phone.reset();
  });

  it(
    `loses nothing, doubles nothing and leaves nobody without a way on, on ${String(DAYS)} days`,
    { timeout: 30_000 + DAYS * 20 },
    async () => {
      for (let number = FROM; number < FROM + DAYS; number++) {
        const day = new Day(number);
        const wrong = await day.live();
        expect(wrong, `day ${String(number)}\n${day.story.join('\n')}`).toEqual([]);
      }
    },
  );
});
