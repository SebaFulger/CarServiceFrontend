import {
  HttpClient,
  HttpContext,
  HttpErrorResponse,
  HttpEvent,
  HttpEventType,
  HttpResponse,
} from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { filter, firstValueFrom, Observable, Subject, tap, throwError } from 'rxjs';
import { apiUrl, queryParams } from '../core/api/api-url';
import {
  Attachment,
  CreateServiceRecordRequest,
  CurrentUser,
  NewAttachment,
  ServiceRecord,
  UpdateServiceRecordRequest,
  VehicleSummary,
} from '../core/api/models';
import { isConnectionProblem, toProblem } from '../core/api/problem';
import { onlyOnce } from '../core/api/request-key';
import { Outbox, Replaced, Waiting } from '../core/device/outbox';
import { Folders } from './folders';
import { FROM_OUTBOX } from './from-outbox';
import { PersonFolder } from './person-folder';
import { PhoneClock } from './phone-clock';
import { PhoneCopy } from './phone-copy';
import {
  ChangedWork,
  Entry,
  isWaitingId,
  NewWork,
  shownWork,
  waitingId,
  WaitingPhoto,
} from './waiting-work';
import { Changes, changesBetween, join, withChanges, workOf, Work } from './work-changes';

/** Until the next attempt. After that every ten minutes, and at once when a signal comes back. */
const PAUSES_S = [5, 30, 120, 600];
/** How long a form or a photo waits for the server before it goes on. */
const ANSWER_MS = 10_000;
const MOST_PHOTOS = 100;
const UPLOAD_TIMEOUT_MS = 600_000;
/** A colleague would have to save this often while one change is under way. */
const MOST_JOINS = 5;
/** What somebody has left who does not come back. */
const KEPT_MS = 30 * 24 * 60 * 60_000;
/** They concern everything that waits, not the entry that has met them. */
const NOT_NOW: readonly string[] = [
  'RATE_LIMITED',
  'UPLOADS_UNAVAILABLE',
  'UNAUTHENTICATED',
  'SESSION_ENDED',
  'CLIENT_TOO_OLD',
];

const ENTRY = 'entry-';
const PHOTO = 'photo-';
/** The server remembers a key for 30 days. The rest is for clocks and for slow lines. */
const REMEMBERED_MS = 28 * 24 * 60 * 60_000;
const REPLACED = 'replaced';
const ARRIVED = 'arrived';

type Answer = ServiceRecord | Attachment;
type Opened = Promise<PersonFolder | undefined>;
type Outcome =
  | { readonly answer: Answer; readonly status: number }
  | { readonly refused: HttpErrorResponse }
  | 'waits';

/** What a page has got before a person began to type. */
export interface Loaded {
  /** The job on the server, with its version. Nothing if it waits here itself. */
  readonly before?: ServiceRecord;
  /** The same with what waited for it at that moment, as the form has shown it. */
  readonly shown?: ServiceRecord;
}

interface SubmitOptions {
  /** The entry whose place this one takes. */
  readonly instead?: string;
  readonly progress?: Listener['progress'];
  readonly opened?: Opened;
}

interface Listener {
  readonly settle: (outcome: Outcome) => void;
  readonly progress: (event: HttpEvent<unknown>) => void;
}

/**
 * What was written on this phone and is not on the server yet (ADR 0017). Everything goes through here, with a signal too, so there
 * is one way and not two. An entry lies in the folder of its person before it is sent, and stays until the server has
 * confirmed it, or until the person gives it up.
 */
@Injectable({ providedIn: 'root' })
export class PhoneOutbox implements Outbox {
  private readonly http = inject(HttpClient);
  private readonly folders = inject(Folders);
  private readonly clock = inject(PhoneClock);
  private readonly copy = inject(PhoneCopy);

  private readonly stored = signal<readonly Entry[]>([]);
  private readonly sending = signal<string | undefined>(undefined);
  private readonly notes = signal<readonly Replaced[]>([]);
  private readonly left = signal(0);
  private readonly arrivals = new Subject<{ from: string; to: string }>();
  /** The jobs that have arrived, under the ids that they had here. */
  private readonly arrived = new Map<string, string>();
  /** What this phone has written last about each job. Whoever replaces their own text needs no word about it. */
  private readonly written = new Map<string, Changes>();
  private readonly listeners = new Map<string, Listener>();
  /** The entries that have a listener. */
  private readonly atForm = signal<ReadonlySet<string>>(new Set());
  private readonly pictures = new Map<string, string>();
  /** Photos whose entry comes in a moment. */
  private readonly beingAdded = new Set<string>();
  private user?: CurrentUser;
  /** Another one for every session, so whoever has waited can tell whether it is still the same. */
  private opened: Opened = Promise.resolve(undefined);
  private running?: Promise<void>;
  private again = false;
  private pauses = 0;
  private timer?: ReturnType<typeof setTimeout>;

  /** Not while a form still waits for the answer: nobody has left it to the queue yet. */
  readonly entries = computed(() =>
    this.stored()
      .filter(({ id }) => !this.atForm().has(id))
      .map((entry) => this.toWaiting(entry)),
  );
  readonly replaced = this.notes.asReadonly();
  readonly sent: Observable<{ from: string; to: string }> = this.arrivals;
  readonly others = this.left.asReadonly();

  /** Call it as soon as it is known who is signed in. */
  open(user: CurrentUser): Promise<void> {
    if (this.user?.id === user.id) {
      this.user = user;
      return this.ready();
    }
    this.close();
    this.user = user;
    this.opened = this.load(user.id);
    void this.ready().then(() => {
      this.wake();
    });
    return this.ready();
  }

  /** Nobody is signed in any more. The files stay, unless the folder is deleted. */
  close(): void {
    clearTimeout(this.timer);
    this.user = undefined;
    this.opened = Promise.resolve(undefined);
    this.stored.set([]);
    this.notes.set([]);
    this.arrived.clear();
    this.written.clear();
    this.letFormsGo();
    this.listeners.clear();
    this.atForm.set(new Set());
    for (const url of this.pictures.values()) {
      URL.revokeObjectURL(url);
    }
    this.pictures.clear();
  }

  /** Tries now: a signal is back, or the app came to the front. */
  wake(): void {
    clearTimeout(this.timer);
    this.pauses = 0;
    void this.run();
  }

  // What the pages ask for

  async create(
    key: string,
    creation: CreateServiceRecordRequest,
    vehicle: VehicleSummary,
  ): Promise<HttpResponse<unknown>> {
    const now = this.clock.now();
    const recordId = waitingId(key);
    const known = (await this.copy.current())?.vehicle(vehicle.id);
    const entry: NewWork = {
      ...this.common(key, vehicle),
      kind: 'new',
      recordId,
      creation,
      shown: shownWork(
        {
          id: recordId,
          vehicle,
          customer: known?.customer,
          createdAt: new Date(now).toISOString(),
          version: 0,
        },
        creation,
        { mechanicName: await this.nameOf(creation.mechanicId), now },
      ),
    };
    return this.submit(entry, entry.shown);
  }

  /**
   * Counts only what the person has changed about what their form had shown. Meanwhile the queue may have taken over what
   * a colleague wrote, and the form does not know that.
   */
  async change(
    key: string,
    recordId: string,
    work: Work,
    { before, shown: began }: Loaded,
  ): Promise<HttpResponse<unknown>> {
    const ahead = this.workFor(recordId);
    const started = began ?? ahead?.shown ?? before;
    const under = ahead?.shown ?? before;
    if (started === undefined || under === undefined) {
      throw new Error('Nobody knows what this job was like');
    }
    const basis = workOf(started);
    const changes = changesBetween(basis, work);
    const shown = shownWork(under, withChanges(workOf(under), changes), {
      mechanicName: await this.nameOf(work.mechanicId, under),
      now: this.clock.now(),
    });
    const behind: ChangedWork = {
      ...this.common(key, under.vehicle),
      kind: 'change',
      recordId,
      basis,
      changes,
      shown,
    };
    if (ahead === undefined) {
      return this.submit({ ...behind, before }, shown);
    }
    if (ahead.tried || this.sending() === ahead.id) {
      // It may have arrived already, so this one goes behind it.
      return this.submit(behind, shown);
    }
    const corrected = { id: key, stopped: false, problem: undefined };
    if (ahead.kind === 'new') {
      const { vehicleId } = ahead.creation;
      const creation = { ...withChanges(ahead.creation, changes), vehicleId };
      return this.submit({ ...ahead, ...corrected, creation, shown }, shown, { instead: ahead.id });
    }
    // The form may not have shown what is under the entry by now, so its fields are counted from what it did show.
    const seen = Object.keys(changes).map((field) => [field, basis[field as keyof Work]]);
    const merged: ChangedWork = {
      ...ahead,
      ...corrected,
      basis: { ...ahead.basis, ...(Object.fromEntries(seen) as Partial<Work>) },
      changes: { ...ahead.changes, ...changes },
      theirs: undefined,
      shown,
    };
    const latest = ahead.theirs ?? ahead.before;
    const entry = latest === undefined ? merged : await this.joined(latest, merged);
    return this.submit(entry, entry.shown, { instead: ahead.id });
  }

  async addPhoto(
    key: string,
    { vehicleId, serviceRecordId, kind, fileName }: NewAttachment,
    file: Blob,
    vehicle: VehicleSummary,
    progress: Listener['progress'],
  ): Promise<HttpResponse<unknown>> {
    if (this.photos().length >= MOST_PHOTOS) {
      return refuse(507, 'OUTBOX_FULL');
    }
    const entry: WaitingPhoto = {
      ...this.common(key, { ...vehicle, id: vehicleId }),
      kind: 'photo',
      recordId: serviceRecordId,
      attachmentKind: kind ?? 'OTHER',
      fileName,
      contentType: file.type,
      sizeBytes: file.size,
    };
    this.beingAdded.add(key);
    const { opened } = this;
    try {
      await (await opened)?.write(PHOTO + key, file);
      const shown = this.toAttachment(entry, URL.createObjectURL(file));
      return await this.submit(entry, shown, { progress, opened });
    } finally {
      this.beingAdded.delete(key);
    }
  }

  /** The id on the server, or the same one if it is not there yet. */
  realId(id: string): string {
    return this.arrived.get(id) ?? id;
  }

  /** What waits for a job, the newest last. */
  workFor(recordId: string): NewWork | ChangedWork | undefined {
    return this.stored()
      .filter(
        (entry): entry is NewWork | ChangedWork =>
          entry.kind !== 'photo' && this.isSame(entry.recordId, recordId),
      )
      .at(-1);
  }

  /** A job of the server with what waits for it. */
  withWaiting(record: ServiceRecord): ServiceRecord {
    const changed = this.stored().filter(
      (entry): entry is ChangedWork =>
        entry.kind === 'change' && this.isSame(entry.recordId, record.id),
    );
    if (changed.length === 0) {
      return record;
    }
    const work = changed.reduce<Work>(
      (so, { changes }) => withChanges(so, changes),
      workOf(record),
    );
    const last = changed[changed.length - 1].shown;
    return {
      ...shownWork(record, work, {
        mechanicName:
          work.mechanicId === record.mechanic.id
            ? record.mechanic.fullName
            : last.mechanic.fullName,
        now: Date.parse(last.updatedAt),
      }),
    };
  }

  newWork(): ServiceRecord[] {
    return this.stored()
      .filter((entry) => entry.kind === 'new')
      .map(({ shown }) => shown);
  }

  async photosFor(vehicleId: string, recordId: string | undefined): Promise<Attachment[]> {
    const folder = await this.opened;
    const photos = this.photos().filter(
      (photo) =>
        photo.vehicle.id === vehicleId &&
        (recordId === undefined || this.isSame(photo.recordId, recordId)),
    );
    const shown: Attachment[] = [];
    for (const photo of photos) {
      const file = this.pictures.has(photo.id) ? undefined : await folder?.read(PHOTO + photo.id);
      if (file !== undefined) {
        const url = URL.createObjectURL(new Blob([file], { type: photo.contentType }));
        this.pictures.set(photo.id, url);
      }
      shown.push(this.toAttachment(photo, this.pictures.get(photo.id) ?? ''));
    }
    return shown.reverse();
  }

  // What a person decides

  retry(id: string): void {
    const patch = { stopped: false, problem: undefined, tried: false };
    void this.patch(id, patch).then(() => {
      this.wake();
    });
  }

  async discard(id: string): Promise<void> {
    const entry = this.find(id);
    if (entry === undefined) {
      return;
    }
    // Nothing that was meant for a new job has anywhere to go without it.
    const gone =
      entry.kind === 'new'
        ? this.stored().filter(({ recordId }) => recordId === entry.recordId)
        : [entry];
    for (const { id } of gone) {
      await this.remove(id);
    }
  }

  async discardRecord(recordId: string): Promise<void> {
    const entry = this.stored().find((candidate) => candidate.recordId === recordId);
    await this.discard(entry?.id ?? '');
  }

  async chooseLines(id: string, whose: 'mine' | 'theirs'): Promise<void> {
    const entry = this.find(id);
    if (entry?.kind !== 'change' || entry.theirs === undefined) {
      return;
    }
    const { lines, ...others } = entry.changes;
    const isMine = whose === 'mine';
    await this.putInto(entry.theirs, {
      ...entry,
      // The person has seen theirs, and has decided.
      basis: { ...entry.basis, lines: workOf(entry.theirs).lines },
      changes: isMine ? { ...others, lines } : others,
    });
    this.wake();
  }

  closeReplaced(recordId: string): void {
    this.notes.update((notes) => notes.filter((note) => !this.isSame(note.recordId, recordId)));
    void this.keep(REPLACED, this.notes());
  }

  async sendAll(): Promise<boolean> {
    this.wake();
    await this.running;
    return this.stored().length === 0;
  }

  async discardOthers(): Promise<void> {
    for (const userId of await this.otherPeople()) {
      await this.folders.delete(userId);
    }
    this.left.set(0);
  }

  // Sending

  /** Keeps it first and sends it then. */
  private async submit(
    entry: Entry,
    shown: Answer,
    { instead, progress = () => undefined, opened = this.opened }: SubmitOptions = {},
  ): Promise<HttpResponse<unknown>> {
    this.atForm.update((ids) => new Set([...ids, entry.id]));
    await this.save(entry, instead, opened);
    if (opened !== this.opened) {
      // It lies in the folder of the person and goes when they are back.
      return new HttpResponse({ status: 200, body: shown });
    }
    const outcome = new Promise<Outcome>((resolve) => {
      let timer: ReturnType<typeof setTimeout>;
      const wait = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          this.listeners.get(entry.id)?.settle('waits');
        }, ANSWER_MS);
      };
      const done = () => {
        clearTimeout(timer);
        this.listeners.delete(entry.id);
        this.atForm.update((ids) => new Set([...ids].filter((id) => id !== entry.id)));
      };
      wait();
      this.listeners.set(entry.id, {
        settle: (outcome) => {
          done();
          resolve(outcome);
        },
        progress: (event) => {
          // As long as something moves nobody has to be told to go on.
          wait();
          progress(event);
        },
      });
    });
    this.wake();
    if (this.copy.asOf() !== undefined) {
      this.listeners.get(entry.id)?.settle('waits');
    }
    const result = await outcome;
    if (result === 'waits') {
      return new HttpResponse({ status: 200, body: shown });
    }
    return 'refused' in result
      ? firstValueFrom(throwError(() => result.refused))
      : new HttpResponse({ status: result.status, body: result.answer });
  }

  private run(): Promise<void> {
    this.again = true;
    this.running ??= this.sendInOrder().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async sendInOrder(): Promise<void> {
    const before = this.stored().length;
    let isThere = false;
    while (this.again) {
      this.again = false;
      // Without the time of the server nobody can say how old an attempt is.
      const isUnsure = this.copy.asOf() !== undefined || !this.clock.isKnown;
      isThere ||= !isUnsure;
      if (!isThere && this.stored().length > 0 && !(isThere = await this.isServerThere())) {
        if (this.again as boolean) {
          continue;
        }
        // What was never sent can still be changed, so nothing is tried in vain.
        this.letFormsGo();
        this.pause(0);
        return;
      }
      let pause: number | undefined;
      for (const { id } of this.stored()) {
        const entry = this.find(id);
        if (entry === undefined || entry.stopped || !this.isReady(entry)) {
          continue;
        }
        if (this.isForgotten(entry)) {
          const problem = { code: 'MAYBE_SENT', fieldErrors: [] } as const;
          await this.save({ ...entry, stopped: true, problem });
          continue;
        }
        const result = await this.attempt(entry);
        if (result === 'over') {
          this.again = this.user !== undefined;
          break;
        }
        if (result === 'not-now') {
          this.pause(this.waitOf);
          this.letFormsGo();
          return;
        }
        if (result === 'later') {
          pause = 0;
        }
      }
      if (pause !== undefined) {
        this.pause(pause);
      }
    }
    if (before > 0 && this.stored().length === 0 && this.user !== undefined) {
      this.pauses = 0;
      void this.copy.refresh(this.user);
    }
  }

  /** Nothing goes out for now. What they have saved waits here. */
  private letFormsGo(): void {
    for (const listener of [...this.listeners.values()]) {
      listener.settle('waits');
    }
  }

  /** A small question. Whatever the answer is, it shows that there is a signal again. */
  private async isServerThere(): Promise<boolean> {
    try {
      const { headers } = await firstValueFrom(
        this.http.get(apiUrl('/users/me'), {
          context: new HttpContext().set(FROM_OUTBOX, true),
          observe: 'response',
        }),
      );
      this.clock.learn(headers.get('Date'));
      return true;
    } catch (error) {
      return !isConnectionProblem(toProblem(error));
    }
  }

  /** What the server has asked for with its last refusal, in seconds. */
  private waitOf = 0;

  /**
   * - `done`: it has arrived, or a person has to look at it.
   * - `later`: the server has failed at this one, and may do better with the next.
   * - `not-now`: nothing can be sent at the moment.
   */
  /** `over`: the session has ended meanwhile. The entry stays as it is, and the server does it only once. */
  private async attempt(first: Entry): Promise<'done' | 'later' | 'not-now' | 'over'> {
    const { opened } = this;
    let entry = first;
    this.sending.set(entry.id);
    try {
      if (!entry.tried) {
        entry = { ...entry, tried: true, triedSince: this.clock.now() };
        await this.save(entry);
      }
      for (let joins = 0; ; joins++) {
        try {
          if (opened !== this.opened) {
            return 'over';
          }
          const { answer, status } = await this.send(entry, opened);
          if (opened !== this.opened) {
            return 'over';
          }
          await this.finish(entry, answer, status);
          return 'done';
        } catch (error) {
          if (opened !== this.opened) {
            return 'over';
          }
          if (!(error instanceof HttpErrorResponse)) {
            throw error;
          }
          const isStale = toProblem(error).code === 'STALE_VERSION' && entry.kind === 'change';
          if (!isStale || joins === MOST_JOINS) {
            return await this.fail(entry, error);
          }
          const next = await this.joinNewest(entry as ChangedWork);
          if (next.stopped) {
            this.listeners.get(entry.id)?.settle('waits');
            return 'done';
          }
          entry = next;
        }
      }
    } catch (error) {
      if (opened !== this.opened) {
        return 'over';
      }
      if (error instanceof HttpErrorResponse) {
        // The newest version could not be fetched.
        return await this.fail(entry, error);
      }
      throw error;
    } finally {
      this.sending.set(undefined);
    }
  }

  private async send(entry: Entry, opened: Opened): Promise<{ answer: Answer; status: number }> {
    const options = {
      context: new HttpContext().set(FROM_OUTBOX, true),
      headers: onlyOnce(entry.id),
      observe: 'response',
    } as const;
    if (entry.kind === 'photo') {
      return this.sendPhoto(entry, options.context, opened);
    }
    const { status, body } = await firstValueFrom(
      entry.kind === 'new'
        ? this.http.post<ServiceRecord>(apiUrl('/service-records'), entry.creation, options)
        : this.http.put<ServiceRecord>(
            apiUrl('/service-records', this.realId(entry.recordId)),
            requestOf(entry),
            options,
          ),
    );
    return { answer: present(body), status };
  }

  private async sendPhoto(
    entry: WaitingPhoto,
    context: HttpContext,
    opened: Opened,
  ): Promise<{ answer: Answer; status: number }> {
    const file = await (await opened)?.read(PHOTO + entry.id);
    // It must not go out in the name of whoever has signed in meanwhile.
    if (file === undefined || opened !== this.opened) {
      return refuse(400, 'FILE_NOT_ACCEPTED');
    }
    const { recordId, attachmentKind: kind, fileName, vehicle } = entry;
    const query: NewAttachment = {
      vehicleId: vehicle.id,
      serviceRecordId: recordId && this.realId(recordId),
      kind,
      fileName,
    };
    const { status, body } = await firstValueFrom(
      this.http
        .post<Attachment>(
          apiUrl('/uploads/attachments'),
          new Blob([file], { type: entry.contentType }),
          {
            context,
            params: queryParams(query),
            headers: onlyOnce(entry.id),
            observe: 'events',
            reportProgress: true,
            timeout: UPLOAD_TIMEOUT_MS,
          },
        )
        .pipe(
          tap((event) => {
            if (event.type === HttpEventType.UploadProgress) {
              this.listeners.get(entry.id)?.progress(event);
            }
          }),
          filter((event) => event instanceof HttpResponse),
        ),
    );
    return { answer: present(body), status };
  }

  private async finish(entry: Entry, answer: Answer, status: number): Promise<void> {
    if (entry.kind === 'new') {
      this.arrived.set(entry.recordId, answer.id);
      await this.keep(ARRIVED, [...this.arrived]);
    }
    if (entry.kind === 'change') {
      const id = this.realId(entry.recordId);
      this.written.set(id, { ...this.written.get(id), ...entry.changes });
    }
    if (entry.kind !== 'photo') {
      // What the person has changed since then goes on top. A colleague may have been here in between.
      const next = this.stored().find(
        (later): later is ChangedWork =>
          later.kind === 'change' &&
          later.before === undefined &&
          this.isSame(later.recordId, entry.recordId),
      );
      if (next !== undefined) {
        await this.putInto(answer as ServiceRecord, next);
        this.again = true;
      }
    }
    await this.remove(entry.id);
    if (entry.kind === 'new') {
      this.again = true;
      this.arrivals.next({ from: entry.recordId, to: answer.id });
    }
    this.listeners.get(entry.id)?.settle({ answer, status });
  }

  private async fail(
    entry: Entry,
    error: HttpErrorResponse,
  ): Promise<'done' | 'later' | 'not-now'> {
    const problem = toProblem(error);
    if (isConnectionProblem(problem)) {
      this.waitOf = 0;
      return 'not-now';
    }
    if (NOT_NOW.includes(problem.code)) {
      this.waitOf = problem.retryAfterSeconds ?? 0;
      return 'not-now';
    }
    const listener = this.listeners.get(entry.id);
    if (error.status >= 500 && problem.code !== 'STORAGE_FULL') {
      listener?.settle('waits');
      return 'later';
    }
    if (listener === undefined) {
      await this.save({ ...entry, tried: false, stopped: true, problem });
    } else {
      // The form is still open and shows it.
      await this.remove(entry.id);
      listener.settle({ refused: error });
    }
    return 'done';
  }

  private async joinNewest(entry: ChangedWork): Promise<ChangedWork> {
    const latest = await firstValueFrom(
      this.http.get<ServiceRecord>(apiUrl('/service-records', this.realId(entry.recordId)), {
        context: new HttpContext().set(FROM_OUTBOX, true),
      }),
    );
    // Given up, or left behind by a session that has ended.
    return this.find(entry.id) === undefined ? entry : this.putInto(latest, entry);
  }

  private async putInto(latest: ServiceRecord, entry: ChangedWork): Promise<ChangedWork> {
    const next = await this.joined(latest, entry);
    await this.save(next);
    return next;
  }

  /**
   * Puts the changes into a job that others may have changed since the person looked at it. Whose text goes is noted, and
   * lines that both have changed become a question.
   */
  private async joined(latest: ServiceRecord, entry: ChangedWork): Promise<ChangedWork> {
    const { recordId, basis, changes, shown } = entry;
    const { work, replaced, linesDiffer } = join(basis, changes, latest);
    if (linesDiffer) {
      return { ...entry, theirs: latest, stopped: true, tried: false };
    }
    await this.note(recordId, latest, replaced);
    const mechanicName =
      work.mechanicId === latest.mechanic.id ? latest.mechanic.fullName : shown.mechanic.fullName;
    return {
      ...entry,
      before: latest,
      basis: workOf(latest),
      shown: shownWork(latest, work, { mechanicName, now: this.clock.now() }),
      theirs: undefined,
      stopped: false,
    };
  }

  /** Keeps the texts of colleagues that were replaced, until the person has read them. */
  private async note(
    recordId: string,
    latest: ServiceRecord,
    replaced: readonly Omit<Replaced, 'recordId'>[],
  ): Promise<void> {
    const own = this.written.get(latest.id) ?? {};
    const current = workOf(latest);
    const news = replaced.filter(
      ({ field }) => !(field in own) || own[field] !== (current[field] ?? null),
    );
    if (news.length > 0) {
      this.notes.update((notes) => [
        ...notes.filter(
          (note) =>
            !this.isSame(note.recordId, recordId) ||
            !news.some(({ field }) => field === note.field),
        ),
        ...news.map((note) => ({ ...note, recordId })),
      ]);
      await this.keep(REPLACED, this.notes());
    }
  }

  private pause(seconds: number): void {
    clearTimeout(this.timer);
    if (this.user === undefined) {
      return;
    }
    const pause = Math.max(seconds, PAUSES_S[Math.min(this.pauses, PAUSES_S.length - 1)]);
    this.pauses++;
    this.timer = setTimeout(() => void this.run(), pause * 1000);
  }

  // The folder

  private async load(userId: string): Promise<PersonFolder> {
    const folder = await this.folders.of(userId);
    const names = folder.names().filter((name) => name.startsWith(ENTRY));
    const files = await Promise.all(names.map(async (name) => decode(await folder.read(name))));
    const entries = files.filter((file) => file !== undefined) as Entry[];
    await this.clearUp(folder);
    const notes = decode(await folder.read(REPLACED)) as Replaced[] | undefined;
    const arrived = decode(await folder.read(ARRIVED)) as [string, string][] | undefined;
    if (this.user?.id === userId) {
      this.stored.set(entries.sort((one, other) => one.order - other.order));
      this.notes.set(notes ?? []);
      for (const [from, to] of arrived ?? []) {
        this.arrived.set(from, to);
      }
      void this.lookAfterOthers();
    }
    return folder;
  }

  private async ready(): Promise<void> {
    await this.opened;
  }

  /** @param instead The entry whose place it takes. */
  /**
   * The photo is written before its entry and deleted after it. If the phone stops the app in between, it belongs to
   * nothing that anybody can see.
   */
  private async clearUp(folder: PersonFolder): Promise<void> {
    const names = folder.names();
    const entries = names.filter((name) => name.startsWith(ENTRY));
    const unfinished = entries.filter((name) => folder.isUnfinished(name));
    const named = new Set(
      entries.filter((name) => !unfinished.includes(name)).map((name) => name.slice(ENTRY.length)),
    );
    const photos = names.filter((name) => {
      const key = name.slice(PHOTO.length);
      return name.startsWith(PHOTO) && !named.has(key) && !this.beingAdded.has(key);
    });
    for (const name of [...unfinished, ...photos]) {
      await folder.delete(name);
    }
  }

  private async save(entry: Entry, instead = entry.id, opened = this.opened): Promise<void> {
    const folder = await opened;
    await folder?.write(ENTRY + entry.id, new Blob([JSON.stringify(entry)]));
    if (opened !== this.opened) {
      return;
    }
    this.stored.update((entries) =>
      entries.some(({ id }) => id === instead)
        ? entries.map((other) => (other.id === instead ? entry : other))
        : [...entries, entry],
    );
    if (instead !== entry.id) {
      await folder?.delete(ENTRY + instead);
    }
  }

  private async patch(
    id: string,
    change: Pick<Entry, 'stopped' | 'problem' | 'tried'>,
  ): Promise<void> {
    const entry = this.find(id);
    if (entry !== undefined) {
      await this.save({ ...entry, ...change });
    }
  }

  private async remove(id: string): Promise<void> {
    const entry = this.find(id);
    this.stored.update((entries) => entries.filter((other) => other.id !== id));
    const folder = await this.opened;
    await folder?.delete(ENTRY + id);
    if (entry?.kind === 'photo') {
      await folder?.delete(PHOTO + id);
      const url = this.pictures.get(id);
      this.pictures.delete(id);
      if (url !== undefined) {
        // A page may still show it for a moment.
        setTimeout(() => {
          URL.revokeObjectURL(url);
        }, ANSWER_MS);
      }
    }
  }

  private async keep(name: string, content: object): Promise<void> {
    await (await this.opened)?.write(name, new Blob([JSON.stringify(content)]));
  }

  /** Also when nobody is signed in: what nobody has touched for 30 days goes. */
  async lookAfterOthers(): Promise<void> {
    let count = 0;
    for (const userId of await this.otherPeople()) {
      const traces = await PersonFolder.traces(userId, ENTRY);
      // A clock that somebody has turned ahead must not cost anybody their work.
      if (Math.min(Date.now(), this.clock.now()) - traces.lastWritten > KEPT_MS) {
        await this.folders.delete(userId);
      } else {
        count += traces.count;
      }
    }
    this.left.set(count);
  }

  private async otherPeople(): Promise<string[]> {
    return (await PersonFolder.people()).filter((userId) => userId !== this.user?.id);
  }

  // Small things

  private common(id: string, { id: vehicleId, licensePlate, brand, model }: VehicleSummary) {
    const last = this.stored().at(-1);
    return {
      format: 1,
      id,
      order: (last?.order ?? 0) + 1,
      vehicle: { id: vehicleId, licensePlate, brand, model },
      since: this.clock.now(),
      tried: false,
      stopped: false,
    } as const;
  }

  private find(id: string): Entry | undefined {
    return this.stored().find((entry) => entry.id === id);
  }

  private photos(): WaitingPhoto[] {
    return this.stored().filter((entry) => entry.kind === 'photo');
  }

  /** A photo waits for its job, and a change for the one before it. */
  /** The server may have it and no longer know its key, so it would make it a second time. */
  private isForgotten({ tried, triedSince }: Entry): boolean {
    return tried && triedSince !== undefined && this.clock.now() - triedSince > REMEMBERED_MS;
  }

  private isReady(entry: Entry): boolean {
    const jobIsThere = entry.recordId === undefined || !isWaitingId(this.realId(entry.recordId));
    return entry.kind === 'new' || (jobIsThere && !(entry.kind === 'change' && !entry.before));
  }

  private isSame(one: string | undefined, other: string): boolean {
    return one !== undefined && this.realId(one) === this.realId(other);
  }

  private async nameOf(mechanicId: string, record?: ServiceRecord): Promise<string> {
    if (mechanicId === record?.mechanic.id) {
      return record.mechanic.fullName;
    }
    return mechanicId === this.user?.id
      ? this.user.fullName
      : ((await this.copy.current())?.mechanicName(mechanicId) ?? '');
  }

  private toAttachment(photo: WaitingPhoto, url: string): Attachment {
    return {
      id: waitingId(photo.id),
      vehicleId: photo.vehicle.id,
      serviceRecordId: photo.recordId,
      kind: photo.attachmentKind,
      fileName: photo.fileName,
      contentType: photo.contentType,
      sizeBytes: photo.sizeBytes,
      uploadedBy: { id: this.user?.id ?? '', fullName: this.user?.fullName ?? '' },
      createdAt: new Date(photo.since).toISOString(),
      url,
    };
  }

  private toWaiting(entry: Entry): Waiting {
    const { id, kind, recordId, vehicle, since, tried, stopped, problem } = entry;
    return {
      id,
      kind,
      recordId,
      vehicle,
      since,
      problem,
      text: entry.kind === 'photo' ? entry.fileName : entry.shown.description,
      state: stopped ? 'stopped' : this.sending() === id ? 'sending' : 'queued',
      editable: !tried,
      lines:
        entry.kind === 'change' && entry.theirs !== undefined
          ? { mine: entry.changes.lines ?? [], theirs: workOf(entry.theirs).lines ?? [] }
          : undefined,
    };
  }
}

function requestOf({ before, changes }: ChangedWork): UpdateServiceRecordRequest {
  if (before === undefined) {
    throw new Error('The job before it has not arrived');
  }
  return { ...withChanges(workOf(before), changes), version: before.version };
}

function present<Body>(body: Body | null): Body {
  if (body === null) {
    throw new Error('The server has answered without a body');
  }
  return body;
}

/** As the server would refuse it. */
function refuse(status: number, code: string): Promise<never> {
  return firstValueFrom(
    throwError(() => new HttpErrorResponse({ status, error: { code, fieldErrors: [] } })),
  );
}

function decode(file: ArrayBuffer | undefined): unknown {
  return file && JSON.parse(new TextDecoder().decode(file));
}
