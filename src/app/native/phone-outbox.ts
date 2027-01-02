import { HttpErrorResponse, HttpEvent, HttpResponse } from '@angular/common/http';
import { computed, ErrorHandler, inject, Injectable, signal, WritableSignal } from '@angular/core';
import { Observable, Subject } from 'rxjs';
import {
  Appointment,
  Attachment,
  CreateServiceRecordRequest,
  CurrentUser,
  NewAttachment,
  ServiceRecord,
  VehicleSummary,
} from '../core/api/models';
import { isConnectionProblem, toProblem } from '../core/api/problem';
import { Work, workOf } from '../core/api/work';
import { Outbox, Waiting } from '../core/device/outbox';
import { NoRoom, OutboxFiles, OutboxFolders } from './outbox-files';
import { Answer, fail, OutboxRequests, refusal } from './outbox-requests';
import * as rules from './outbox-rules';
import { PhoneClock } from './phone-clock';
import { PhoneCopy } from './phone-copy';
import { ChangedWork, Entry, NewWork, shownWork, waitingId, WaitingPhoto } from './waiting-work';
import { changesBetween, onto, withChanges } from './work-changes';

/** Until the next attempt. After that every ten minutes, and at once when a signal comes back. */
const PAUSES_S = [5, 30, 120, 600];
/** How long a form or a photo waits for the server before it goes on. */
const ANSWER_MS = 10_000;
const MOST_PHOTOS = 100;
/** A colleague would have to save this often while one change is under way. */
const MOST_JOINS = 5;

type Progress = (event: HttpEvent<unknown>) => void;
type Outcome = HttpResponse<Answer> | HttpErrorResponse | 'waits';

/** What a page has got before a person began to type. */
export interface Loaded {
  /** The job as the form has shown it, with what waited for it at that moment. */
  readonly shown: ServiceRecord;
  /** The same as the server had it. Nothing if it waited here itself. */
  readonly before?: ServiceRecord;
}

/** Somebody is signed in. Whatever is begun meanwhile is theirs, also if it ends when somebody else is here. */
interface Stay {
  user: CurrentUser;
  /** The requests of this person are answered as long as it lasts, see `Session.sitting`. */
  readonly sitting: AbortSignal;
  readonly files: WritableSignal<OutboxFiles | undefined>;
  /** Those that wait for an answer, each under the id of its entry. */
  readonly forms: WritableSignal<ReadonlyMap<string, Form>>;
  /** Nobody else ever waits for this one. */
  running?: Promise<void>;
  /** What is being sent. */
  step?: Promise<unknown>;
  /** The phone had no room to note it, so nothing was sent. */
  isFull?: boolean;
  /** Work was begun from an appointment, and the copy has only heard that from this phone. */
  isCopyBehind?: boolean;
}

interface Sending {
  readonly file: Blob;
  readonly progress: Progress;
  /** It was refused, but its entry stays with what the form has sent. */
  readonly staysBehind: () => void;
}

/** A form or a photo of a page. It waits for a while, and then leaves its entry to the queue. */
interface Form {
  readonly recordId?: string;
  /** There is nothing in the entry that was there before this form. */
  readonly isAllOfIt: boolean;
  readonly progress: Progress;
  readonly staysBehind: () => void;
  /** Whoever takes it has to settle it. */
  readonly take: () => void;
  readonly settle: (outcome: Outcome) => void;
}

/**
 * What was written on this phone and is not on the server yet (ADR 0017). Everything goes through here, with a signal
 * too, so there is one way and not two. What becomes of an entry is decided in `outbox-rules.ts`. This is when it is
 * sent, and who hears of it.
 */
@Injectable({ providedIn: 'root' })
export class PhoneOutbox implements Outbox {
  private readonly folders = inject(OutboxFolders);
  private readonly requests = inject(OutboxRequests);
  private readonly clock = inject(PhoneClock);
  private readonly copy = inject(PhoneCopy);
  private readonly errors = inject(ErrorHandler);

  private readonly stay = signal<Stay | undefined>(undefined);
  private readonly queue = computed(() => this.stay()?.files()?.queue() ?? rules.EMPTY);
  private readonly sending = signal<string | undefined>(undefined);
  private readonly left = signal(0);
  private readonly arrivals = new Subject<{ from: string; to: string }>();
  private readonly pictures = new Map<string, string>();
  /** How often somebody has asked for a round. */
  private asked = 0;
  private pauses = 0;
  private timer?: ReturnType<typeof setTimeout>;
  /** The server takes no photos at the moment, and everything else. That may last for days (ADR 0030). */
  private readonly photosHeldUp = signal(false);
  /** The last round has not reached the server, so everything waits for a signal, and photos too. */
  private readonly isCutOff = signal(false);
  private photoPauses = 0;
  /** As long as it runs no photo is tried, or each job that is saved would send the same one in vain again. */
  private photoTimer?: ReturnType<typeof setTimeout>;

  private readonly waitsForSignal = computed(
    () => this.isCutOff() || this.copy.asOf() !== undefined,
  );

  /** Not while a form still waits for the answer: nobody has left it to the queue yet. */
  readonly entries = computed(() =>
    this.queue()
      .entries.filter(({ id }) => this.stay()?.forms().has(id) !== true)
      .map((entry) => this.toWaiting(entry)),
  );
  readonly replaced = computed(() =>
    this.queue().notes.map((note) => ({ ...note, recordId: this.realId(note.recordId) })),
  );
  readonly sent: Observable<{ from: string; to: string }> = this.arrivals;
  readonly others = this.left.asReadonly();
  /**
   * What a form has sent about a job that was refused, and waits here all the same, by the job as that form has shown it.
   * Whatever the form sends next is a change of this.
   */
  private readonly kept = new WeakMap<ServiceRecord, Work>();

  /**
   * Call it as soon as it is known who is signed in.
   *
   * @param sitting When it ends, nothing is sent for this person any more.
   */
  async open(user: CurrentUser, sitting: AbortSignal): Promise<void> {
    const present = this.stay();
    if (present?.sitting === sitting) {
      present.user = user;
      return;
    }
    this.close();
    if (sitting.aborted) {
      return;
    }
    const stay: Stay = { user, sitting, files: signal(undefined), forms: signal(new Map()) };
    this.stay.set(stay);
    sitting.addEventListener('abort', () => {
      if (this.isHere(stay)) {
        this.close();
      }
    });
    await this.filesOf(stay).catch((error: unknown) => {
      // Each round tries again.
      this.report(error);
    });
    if (this.isHere(stay)) {
      this.wake();
      void this.lookAfterOthers();
    }
  }

  /** Nobody is signed in any more. The files stay, unless the folder is deleted. */
  close(): void {
    clearTimeout(this.timer);
    this.letPhotosTry();
    this.photosHeldUp.set(false);
    this.isCutOff.set(false);
    const stay = this.stay();
    this.stay.set(undefined);
    this.sending.set(undefined);
    if (stay !== undefined) {
      letFormsGo(stay);
    }
    this.dropPictures();
  }

  /** Tries now: a signal is back, or the app came to the front. */
  wake(): void {
    this.letPhotosTry();
    this.goOn();
  }

  /** There is something new to send. */
  private goOn(): void {
    clearTimeout(this.timer);
    this.pauses = 0;
    void this.run();
  }

  // What the pages ask for

  create(
    key: string,
    creation: CreateServiceRecordRequest,
    car: VehicleSummary | Promise<VehicleSummary>,
  ): Promise<HttpResponse<unknown>> {
    return this.save(key, async (stay) => {
      const vehicle = await car;
      const now = this.clock.now();
      const recordId = waitingId(key);
      const about = {
        id: recordId,
        vehicle,
        customer: (await this.copy.current())?.vehicle(vehicle.id)?.customer,
        createdAt: new Date(now).toISOString(),
        version: 0,
      };
      const mechanicName = await this.nameOf(creation.mechanicId, stay);
      const shown = shownWork(about, creation, { mechanicName, now });
      return { ...this.common(key, vehicle), kind: 'new', recordId, creation, shown };
    });
  }

  /**
   * Counts only what the person has changed about what their form had shown. Meanwhile the queue may have taken over what
   * a colleague wrote, and the form does not know that.
   */
  change(
    key: string,
    recordId: string,
    work: Work,
    { before, shown: began }: Loaded,
  ): Promise<HttpResponse<unknown>> {
    const make = async (stay: Stay, queue: rules.Queue): Promise<ChangedWork> => {
      const under = rules.workFor(queue, recordId)?.shown ?? began;
      const basis = this.kept.get(began) ?? workOf(began);
      const changes = changesBetween(basis, work);
      const now = workOf(under);
      const shown = shownWork(under, withChanges(now, onto(now, basis, changes)), {
        mechanicName: await this.nameOf(work.mechanicId, stay, under),
        now: this.clock.now(),
        types: rules.typesIn(under),
      });
      const about = this.common(key, under.vehicle);
      return { ...about, kind: 'change', recordId, before, basis, changes, shown };
    };
    return this.save(key, make, { staysBehind: () => this.kept.set(began, work) });
  }

  addPhoto(
    key: string,
    { vehicleId, serviceRecordId, kind, fileName }: NewAttachment,
    file: Blob,
    car: VehicleSummary | Promise<VehicleSummary>,
    progress: Progress,
  ): Promise<HttpResponse<unknown>> {
    const make = async (): Promise<WaitingPhoto> => ({
      ...this.common(key, { ...(await car), id: vehicleId }),
      kind: 'photo',
      recordId: serviceRecordId,
      attachmentKind: kind ?? 'OTHER',
      fileName,
      contentType: file.type,
      sizeBytes: file.size,
    });
    return this.save(key, make, { file, progress });
  }

  /** Whoever opens a page now sees what was saved a moment ago. */
  async settled(): Promise<void> {
    const stay = this.stay();
    // At a start the first page may be quicker than the files. Whatever cannot be read is reported by each round.
    const files = stay && (await this.filesOf(stay).catch(() => undefined));
    await files?.settled();
  }

  realId(id: string): string {
    return rules.realId(this.queue(), id);
  }

  /** What waits for a job, the newest last. */
  workFor(recordId: string): NewWork | ChangedWork | undefined {
    return rules.workFor(this.queue(), recordId);
  }

  /** What a colleague wrote under a change that waits is not in it, because nobody has shown that to the person. */
  seenOf(record: ServiceRecord): Work[] {
    const sent = this.kept.get(record);
    const before = rules
      .allWorkFor(this.queue(), record.id)
      .flatMap((entry) => (entry.kind === 'change' ? [entry.basis] : []));
    return sent === undefined ? before : [sent, ...before];
  }

  isGivenUp(recordId: string): boolean {
    // As long as the queue is not read, nobody knows.
    const queue = this.stay()?.files()?.queue();
    return queue !== undefined && rules.isGivenUp(queue, recordId);
  }

  /** A job of the server with what waits for it. */
  withWaiting(record: ServiceRecord): ServiceRecord {
    const changed = rules
      .allWorkFor(this.queue(), record.id)
      .filter((entry) => entry.kind === 'change');
    const last = changed.at(-1)?.shown;
    if (last === undefined) {
      return record;
    }
    const work = changed.reduce<Work>(
      (so, { basis, changes }) => withChanges(so, onto(so, basis, changes)),
      workOf(record),
    );
    const { mechanic } = work.mechanicId === record.mechanic.id ? record : last;
    return shownWork(record, work, {
      mechanicName: mechanic.fullName,
      now: Date.parse(last.updatedAt),
      types: rules.typesIn(record, last),
    });
  }

  /** An appointment of the server as it will be once the jobs that wait have arrived. */
  withWork(appointment: Appointment): Appointment {
    return rules.withWork(this.queue(), appointment);
  }

  appointmentOf(recordId: string): string | undefined {
    return rules.appointmentOf(this.queue(), recordId);
  }

  /** Each job that waits, as it will be, and as the server has it. That is missing for a new one. */
  waitingJobs(): rules.JobInQueue[] {
    return rules.jobsIn(this.queue());
  }

  async photosFor(vehicleId: string, recordId: string | undefined): Promise<Attachment[]> {
    const stay = this.stay();
    if (stay === undefined) {
      return [];
    }
    const files = await this.filesOf(stay);
    const queue = files.queue();
    const shown: Attachment[] = [];
    for (const entry of queue.entries) {
      if (
        entry.kind === 'photo' &&
        entry.vehicle.id === vehicleId &&
        (recordId === undefined || rules.isSame(queue, entry.recordId, recordId))
      ) {
        const file = this.pictures.has(entry.id) ? undefined : await files.photo(entry.id);
        if (file !== undefined && this.isHere(stay)) {
          const url = URL.createObjectURL(new Blob([file], { type: entry.contentType }));
          this.pictures.set(entry.id, url);
        }
        shown.push(toAttachment(entry, stay.user, this.pictures.get(entry.id) ?? ''));
      }
    }
    return shown.reverse();
  }

  // What a person decides

  retry(id: string): void {
    void this.decide((queue) => rules.retry(queue, id, this.clock.now()));
  }

  async giveUp(id: string): Promise<boolean> {
    if (this.sending() === id) {
      // The question was open for a while, and only the answer shows whether there is still something to give up.
      await this.stay()?.step;
    }
    let isGone = false as boolean;
    await this.decide((queue) => {
      const next = rules.giveUp(queue, id);
      isGone = next !== queue;
      return next;
    });
    this.dropPictures();
    // The phone may not have been able to write it.
    return isGone && rules.find(this.queue(), id) === undefined;
  }

  chooseLines(id: string, whose: 'mine' | 'theirs'): Promise<void> {
    return this.decide((queue) => rules.chooseLines(queue, id, whose));
  }

  closeReplaced(recordId: string): void {
    void this.decide((queue) => rules.closeNotes(queue, recordId));
  }

  async sendAll(): Promise<boolean> {
    const stay = this.stay();
    this.wake();
    await stay?.running;
    if (stay?.isFull) {
      return fail(refusal(507, 'PHONE_FULL'));
    }
    // The session may have ended meanwhile, and the queue of nobody is always empty.
    return stay?.files()?.queue().entries.length === 0;
  }

  async discardOthers(): Promise<void> {
    await this.folders.deleteOthers(this.stay()?.user.id);
    this.left.set(0);
  }

  /** Also when nobody is signed in: what nobody has touched for 30 days goes. */
  async lookAfterOthers(): Promise<void> {
    const now = Math.min(Date.now(), this.clock.now());
    this.left.set(await this.folders.lookAfterOthers(this.stay()?.user.id, now));
  }

  /** If the phone has no room for it, everything stays as it is. */
  private async decide(rule: (queue: rules.Queue) => rules.Queue): Promise<void> {
    const stay = this.stay();
    const files = stay?.files();
    if (stay !== undefined && files !== undefined) {
      await this.apply(stay, files, rule).catch((error: unknown) => {
        this.report(error);
      });
      this.goOn();
    }
  }

  // Sending

  /**
   * Keeps it first and sends it then. Its place in the queue, and whose it is, are certain before anything is waited for.
   *
   * @param make Gets the queue as it is when its turn comes.
   */
  private async save(
    id: string,
    make: (stay: Stay, queue: rules.Queue) => Promise<Entry>,
    { file, progress = () => undefined, staysBehind = () => undefined }: Partial<Sending> = {},
  ): Promise<HttpResponse<unknown>> {
    const stay = this.stay();
    if (stay === undefined) {
      // It would lie in no folder, so nobody may believe that it was saved.
      return fail(refusal(401, 'SESSION_ENDED'));
    }
    let waiting: Answer | undefined;
    let form: Form | undefined;
    let answer: (outcome: Outcome) => void = () => undefined;
    const outcome = new Promise<Outcome>((resolve) => (answer = resolve));
    const rule = async (queue: rules.Queue) => {
      const entry = await make(stay, queue);
      if (rules.isHomeless(queue, entry)) {
        answer(refusal(404, 'SERVICE_RECORD_NOT_FOUND'));
        return queue;
      }
      if (file && queue.entries.filter(({ kind }) => kind === 'photo').length >= MOST_PHOTOS) {
        answer(refusal(507, 'OUTBOX_FULL'));
        return queue;
      }
      waiting =
        entry.kind === 'photo'
          ? toAttachment(entry, stay.user, file ? URL.createObjectURL(file) : '')
          : entry.shown;
      // The form of a photo waits for that alone, and not for its job.
      const recordId = entry.kind === 'photo' ? undefined : entry.recordId;
      const made = formOf(stay, recordId, { progress, staysBehind }, answer);
      form = made;
      stay.forms.update((forms) => new Map(forms).set(id, made));
      return rules.save(queue, entry);
    };
    try {
      const files = stay.files() ?? (await this.filesOf(stay));
      await this.apply(stay, files, rule, file && { id, file });
    } catch (error) {
      // It has no entry, so it must not wait for that of another one.
      form?.take();
      return tellThatFull(error);
    }
    if (this.isHere(stay)) {
      this.goOn();
    }
    if (!this.isHere(stay) || this.copy.asOf() !== undefined) {
      // It lies in the folder of the person, and goes when there is a signal, or when they are back.
      letFormsGo(stay);
    }
    const result = await outcome;
    if (result === 'waits') {
      return new HttpResponse({ status: 200, body: waiting });
    }
    return result instanceof HttpErrorResponse ? fail(result) : result;
  }

  /** Whatever happens to the queue, a form goes on waiting for the entry that has what it wrote. */
  private apply(
    stay: Stay,
    files: OutboxFiles,
    rule: (queue: rules.Queue) => rules.Queue | Promise<rules.Queue>,
    photo?: { id: string; file: Blob },
  ): Promise<rules.Queue> {
    return files.change(async (queue) => {
      const next = await rule(queue);
      stay.forms.update((forms) => {
        const moved = [...forms].map(([id, form]): [string, Form] => {
          const other = rules.find(next, id) ?? rules.workFor(next, form.recordId ?? '');
          return other === undefined || other.id === id
            ? [id, form]
            : [other.id, { ...form, isAllOfIt: false }];
        });
        return new Map(moved);
      });
      return next;
    }, photo);
  }

  /** One round after the other. Whoever asks during one gets another one after it. */
  private run(): Promise<void> {
    const stay = this.stay();
    if (stay === undefined) {
      return Promise.resolve();
    }
    const asked = ++this.asked;
    stay.running ??= this.sendInOrder(stay).finally(() => {
      stay.running = undefined;
      return asked !== this.asked && this.isHere(stay) ? this.run() : undefined;
    });
    return stay.running;
  }

  private async sendInOrder(stay: Stay): Promise<void> {
    const { asked } = this;
    // Also if the phone has no room to note what is being sent.
    let pause: number | undefined = 0;
    try {
      const files = await this.filesOf(stay);
      const hasJobs = () => files.queue().entries.some(({ kind }) => kind !== 'photo');
      const hadWork = files.queue().entries.length > 0 && this.isHere(stay);
      const hadJobs = hasJobs();
      pause = hadWork ? await this.round(stay, files) : undefined;
      if (asked === this.asked) {
        // Nothing more happens for now, and one that stands behind another has not had its turn.
        letFormsGo(stay, (id) => rules.find(files.queue(), id) !== undefined);
      }
      const isEmpty = files.queue().entries.length === 0;
      if (hadWork && isEmpty && this.isHere(stay)) {
        this.pauses = 0;
      }
      // Photos that are held up stay for days, and the copy knows nothing of photos anyway.
      const isDone = isEmpty || (this.photosHeldUp() && hadJobs && !hasJobs());
      if (((hadWork && isDone) || stay.isCopyBehind) && this.isHere(stay)) {
        stay.isCopyBehind = false;
        void this.copy.refresh(stay.user, stay.sitting);
      }
      stay.isFull = false;
    } catch (error) {
      stay.isFull = error instanceof NoRoom;
      this.report(error);
    }
    if (this.isHere(stay)) {
      this.sending.set(undefined);
      if (pause !== undefined) {
        this.pause(pause);
      }
    }
  }

  /** Returns how many seconds to wait at least until the next one, or nothing if everything has had its turn. */
  private async round(stay: Stay, files: OutboxFiles): Promise<number | undefined> {
    // Without the time of the server nobody can say how old an attempt is.
    const isUnsure = this.copy.asOf() !== undefined || !this.clock.isKnown;
    if (isUnsure && !(await this.requests.isServerThere(stay.sitting))) {
      // What was never sent can still be changed, so nothing is tried in vain.
      letFormsGo(stay);
      this.isCutOff.set(true);
      return 0;
    }
    this.isCutOff.set(false);
    const failures = new Map<string, number>();
    const hasFailed = (id: string) => (failures.get(id) ?? 0) > MOST_JOINS;
    const isPassed = ({ id, kind }: Entry) =>
      hasFailed(id) || (kind === 'photo' && this.photoTimer !== undefined);
    const isPassedOrPhoto = (entry: Entry) => entry.kind === 'photo' || isPassed(entry);
    while (this.isHere(stay)) {
      // A photo that is most likely refused again takes long, and a form may be waiting for its job.
      const ahead = this.photosHeldUp()
        ? rules.nextToSend(files.queue(), isPassedOrPhoto)
        : undefined;
      const entry = ahead ?? rules.nextToSend(files.queue(), isPassed);
      if (entry === undefined) {
        return [...failures.keys()].some(hasFailed) ? 0 : undefined;
      }
      this.sending.set(entry.id);
      const step = this.attempt(stay, files, entry);
      stay.step = step.catch(() => undefined);
      const verdict = await step;
      if (typeof verdict === 'number') {
        letFormsGo(stay);
        return verdict;
      }
      if (entry.kind === 'photo' && verdict !== 'no-photos' && this.isHere(stay)) {
        // Taken, or refused for another reason.
        this.photosHeldUp.set(false);
        this.photoPauses = 0;
      }
      if (verdict === 'later') {
        failures.set(entry.id, Infinity);
      } else if (verdict === 'stale') {
        failures.set(entry.id, (failures.get(entry.id) ?? 0) + 1);
      }
    }
    return undefined;
  }

  /**
   * Asks the server one thing about an entry. If the session ends meanwhile, the entry stays as it is: the server does
   * it only once.
   *
   * @returns A number if nothing can be sent at the moment, with the seconds that the server wants to be left alone.
   */
  private async attempt(
    stay: Stay,
    files: OutboxFiles,
    entry: Entry,
  ): Promise<rules.Verdict | number | undefined> {
    const { id } = entry;
    try {
      await (entry.kind === 'change' && entry.before === undefined
        ? this.load(stay, files, entry)
        : this.send(stay, files, id));
      return undefined;
    } catch (error) {
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      return this.isHere(stay) ? await this.refuse(stay, files, entry, error) : undefined;
    } finally {
      // It has stopped, or has gone into another one, so there will be no answer.
      const left = rules.find(files.queue(), id);
      if (left?.state !== 'waits' && left?.state !== 'sent') {
        stay.forms().get(id)?.settle('waits');
      }
    }
  }

  private async load(stay: Stay, files: OutboxFiles, { id, recordId }: ChangedWork): Promise<void> {
    const address = rules.realId(files.queue(), recordId);
    const latest = await this.requests.latest(stay.sitting, address);
    if (latest !== undefined) {
      await this.apply(stay, files, (queue) => rules.putInto(queue, id, latest));
    }
  }

  private async send(stay: Stay, files: OutboxFiles, id: string): Promise<void> {
    const queue = await this.apply(stay, files, (queue) => rules.send(queue, id, this.clock.now()));
    // As it is now: somebody may have written on, or given it up.
    const entry = rules.find(queue, id);
    const photo = entry?.kind === 'photo' ? await files.photo(id) : undefined;
    if (entry?.state !== 'sent' || !this.isHere(stay)) {
      return;
    }
    const answer = await this.requests.send(
      stay.sitting,
      entry,
      entry.recordId && rules.realId(queue, entry.recordId),
      { photo, progress: (event) => stay.forms().get(id)?.progress(event) },
    );
    if (answer === undefined || !this.isHere(stay)) {
      return;
    }
    const form = stay.forms().get(id);
    form?.take();
    if (entry.kind === 'new' && entry.creation.appointmentId !== undefined) {
      // Before its entry goes, so that at any moment one of the two knows that this work was begun.
      await this.copy.learnStarted(answer.body as ServiceRecord, entry.creation.appointmentId);
      stay.isCopyBehind = true;
    }
    try {
      await this.apply(stay, files, (queue) => rules.done(queue, id, answer.body.id));
    } catch (error) {
      // The phone cannot note it, so it asks again later and hears the same.
      form?.settle('waits');
      throw error;
    }
    if (entry.kind === 'new') {
      this.arrivals.next({ from: entry.recordId, to: answer.body.id });
    }
    this.dropPictures();
    form?.settle(answer);
  }

  private async refuse(
    stay: Stay,
    files: OutboxFiles,
    { id, state }: Entry,
    error: HttpErrorResponse,
  ): Promise<rules.Verdict | number> {
    const problem = toProblem(error);
    const verdict = rules.verdictOn(error);
    switch (verdict) {
      case 'not-now':
        this.isCutOff.set(isConnectionProblem(problem));
        return problem.retryAfterSeconds ?? 0;
      case 'no-photos':
        // Before the page hears that the photo waits here.
        this.photosHeldUp.set(true);
        this.restPhotos();
        await this.apply(stay, files, (queue) =>
          rules.heldUp(queue, id, state === 'waits'),
        ).finally(() => stay.forms().get(id)?.settle('waits'));
        break;
      case 'later':
        stay.forms().get(id)?.settle('waits');
        await this.apply(stay, files, (queue) =>
          rules.failed(queue, id, problem, this.clock.now()),
        );
        break;
      case 'stale':
        await this.apply(stay, files, (queue) => rules.stale(queue, id));
        break;
      case 'unclear':
        await this.apply(stay, files, (queue) => rules.unclear(queue, id, problem));
        break;
      case 'refused': {
        let form: Form | undefined;
        await this.apply(stay, files, (queue) => {
          // Whoever has stopped waiting by now has left it to the queue, and nobody else would show it.
          form = stay.forms().get(id);
          form?.take();
          return rules.refused(queue, id, problem, form?.isAllOfIt ?? false);
        }).finally(() => {
          if (rules.find(files.queue(), id) !== undefined) {
            form?.staysBehind();
          }
          form?.settle(error);
        });
      }
    }
    return verdict;
  }

  private pause(seconds: number): void {
    clearTimeout(this.timer);
    const pause = Math.max(seconds, pauseAfter(this.pauses++));
    this.timer = setTimeout(() => void this.run(), pause * 1000);
  }

  /** They have pauses of their own, which do not begin again with each job that is saved meanwhile. */
  private restPhotos(): void {
    clearTimeout(this.photoTimer);
    this.photoTimer = setTimeout(
      () => {
        this.photoTimer = undefined;
        void this.run();
      },
      pauseAfter(this.photoPauses++) * 1000,
    );
  }

  private letPhotosTry(): void {
    clearTimeout(this.photoTimer);
    this.photoTimer = undefined;
    this.photoPauses = 0;
  }

  // Small things

  /** Not a full phone, about which nobody but its owner can do anything. */
  private report(error: unknown): void {
    if (!(error instanceof NoRoom)) {
      this.errors.handleError(error);
    }
  }

  private isHere(stay: Stay): boolean {
    return this.stay() === stay;
  }

  /** Asked for again each time, because the phone may not hand out the key at once. */
  private async filesOf({ user, files }: Stay): Promise<OutboxFiles> {
    const opened = files() ?? (await this.folders.of(user.id));
    files.set(opened);
    return opened;
  }

  private common(id: string, { id: vehicleId, licensePlate, brand, model }: VehicleSummary) {
    return {
      format: 1,
      id,
      // The queue gives it its place.
      order: 0,
      vehicle: { id: vehicleId, licensePlate, brand, model },
      since: this.clock.now(),
      state: 'waits',
    } as const;
  }

  private async nameOf(
    mechanicId: string,
    { user }: Stay,
    record?: ServiceRecord,
  ): Promise<string> {
    if (mechanicId === record?.mechanic.id) {
      return record.mechanic.fullName;
    }
    return mechanicId === user.id
      ? user.fullName
      : ((await this.copy.current())?.mechanicName(mechanicId) ?? '');
  }

  /** Those of photos that are not here any more. */
  private dropPictures(): void {
    for (const [id, url] of [...this.pictures]) {
      if (rules.find(this.queue(), id) === undefined) {
        this.pictures.delete(id);
        // A page may still show it for a moment.
        setTimeout(() => {
          URL.revokeObjectURL(url);
        }, ANSWER_MS);
      }
    }
  }

  private toWaiting(entry: Entry): Waiting {
    const { id, kind, recordId, vehicle, since, state, problem } = entry;
    const isGoing = state === 'waits' || state === 'sent';
    return {
      id,
      kind,
      recordId: recordId && this.realId(recordId),
      vehicle,
      since,
      problem,
      text: entry.kind === 'photo' ? entry.fileName : entry.shown.description,
      state: !isGoing ? 'stopped' : this.sending() === id ? 'sending' : 'queued',
      editable: state !== 'sent' && state !== 'unclear',
      isHeldUp: kind === 'photo' && isGoing && this.photosHeldUp() && !this.waitsForSignal(),
      lines:
        entry.kind === 'change' && entry.theirs !== undefined
          ? { mine: entry.changes.lines ?? [], theirs: workOf(entry.theirs).lines ?? [] }
          : undefined,
    };
  }
}

function pauseAfter(pauses: number): number {
  return PAUSES_S[Math.min(pauses, PAUSES_S.length - 1)];
}

function formOf(
  stay: Stay,
  recordId: string | undefined,
  { progress, staysBehind }: Pick<Sending, 'progress' | 'staysBehind'>,
  resolve: (outcome: Outcome) => void,
): Form {
  let timer: ReturnType<typeof setTimeout>;
  const take = () => {
    clearTimeout(timer);
    stay.forms.update((forms) => new Map([...forms].filter(([, other]) => other.take !== take)));
  };
  const settle = (outcome: Outcome) => {
    take();
    resolve(outcome);
  };
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      settle('waits');
    }, ANSWER_MS);
  };
  wait();
  return {
    recordId,
    isAllOfIt: true,
    staysBehind,
    take,
    settle,
    progress: (event) => {
      // As long as something moves nobody has to be told to go on.
      wait();
      progress(event);
    },
  };
}

function tellThatFull(error: unknown): Promise<never> {
  return error instanceof NoRoom
    ? fail(refusal(507, 'PHONE_FULL'))
    : Promise.reject(error as Error);
}

/** Nothing goes out for now. What they have saved waits here. */
function letFormsGo({ forms }: Stay, whose: (id: string) => boolean = () => true): void {
  for (const [id, { settle }] of [...forms()]) {
    if (whose(id)) {
      settle('waits');
    }
  }
}

function toAttachment(photo: WaitingPhoto, user: CurrentUser, url: string): Attachment {
  return {
    id: waitingId(photo.id),
    vehicleId: photo.vehicle.id,
    serviceRecordId: photo.recordId,
    kind: photo.attachmentKind,
    fileName: photo.fileName,
    contentType: photo.contentType,
    sizeBytes: photo.sizeBytes,
    uploadedBy: { id: user.id, fullName: user.fullName },
    createdAt: new Date(photo.since).toISOString(),
    url,
  };
}
