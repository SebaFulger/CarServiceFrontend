import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, ErrorHandler, inject, Injectable, signal } from '@angular/core';
import { apiUrl } from '../core/api/api-url';
import { CurrentUser, ServiceRecord } from '../core/api/models';
import { OfflineCopy } from '../core/device/offline-copy';
import { dayIn } from '../core/i18n/formats';
import { Folders } from './folders';
import { Copy, KeptCopy, OfflineAnswers, Question } from './offline-answers';
import { PersonFolder } from './person-folder';
import { PhoneClock } from './phone-clock';
import { whileSignedIn } from './while-signed-in';

/** A long weekend. Whoever was removed or erased is gone from every phone after that (ADR 0017). */
const READABLE_MS = 72 * 60 * 60_000;
/** Phones correct their clock by themselves. More than this back means that somebody has turned it. */
const CORRECTION_MS = 60 * 60_000;
/** How exactly the phone remembers what its clock has shown. */
const SEEN_EVERY_MS = 10 * 60_000;
/** After a request that hung, so that not every page hangs as well. */
const SILENCE_MS = 20_000;
const NOT_MODIFIED = 304;
/** 5,000 vehicles on a slow line. */
const FETCH_TIMEOUT_MS = 120_000;

const PERSON = 'person';
const COPY = 'copy';

/** The small file, which a start without a signal reads first. */
interface Person {
  readonly user: CurrentUser;
  readonly etag: string | null;
  /** When the server answered last, by its clock and by that of the phone. */
  readonly heardAt: number;
  readonly notedAt: number;
  /** The latest time that the phone has shown since. Whoever turns its clock back does not get more than three days. */
  readonly seenAt: number;
}

/**
 * What the server has given this phone to read without a signal. It always replaces the whole copy, so whoever was
 * erased is in no file after the next answer.
 */
@Injectable({ providedIn: 'root' })
export class PhoneCopy implements OfflineCopy {
  private readonly http = inject(HttpClient);
  private readonly folders = inject(Folders);
  private readonly clock = inject(PhoneClock);
  private readonly app = inject(DestroyRef);
  private readonly errors = inject(ErrorHandler);
  private readonly shown = signal<number | undefined>(undefined);
  private userId?: string;
  private person?: Person;
  private answers?: Promise<OfflineAnswers | undefined>;
  private fetching?: { readonly sitting: AbortSignal; user: CurrentUser; end: Promise<void> };
  private silentUntil = 0;
  /** Goes up with everybody who leaves, so that nothing goes on for them. */
  private departures = 0;
  /** Goes up when this phone knows something that a copy on its way here may not have. */
  private news = 0;
  /** One after the other, so that nothing is written again after it was deleted. */
  private lastStep: Promise<unknown> = Promise.resolve();

  /** The phone may have no room for it. */
  private readonly report = (error: unknown): void => {
    this.errors.handleError(error);
  };

  private readonly whole = signal(true);
  private readonly confirmed = signal(0);

  readonly asOf = this.shown.asReadonly();
  readonly complete = this.whole.asReadonly();
  /** Counts how often the server has sent a copy, or said that this one is still right. */
  readonly confirmations = this.confirmed.asReadonly();

  /** Whoever was signed in here last, if their copy may still be read. */
  async remember(userId: string): Promise<CurrentUser | undefined> {
    const { departures } = this;
    const folder = await this.folders.of(userId);
    const person = parse(await folder.read(PERSON)) as Person | undefined;
    if (person === undefined || departures !== this.departures) {
      return undefined;
    }
    this.userId = userId;
    this.person = person;
    if (!this.clock.isKnown) {
      // The server may have told it since, when this person signed in.
      this.clock.difference = person.heardAt - person.notedAt;
    }
    this.answers = this.load(folder, person.user);
    return (await this.isReadable()) ? person.user : undefined;
  }

  /**
   * Fetches the copy of the person who is signed in, unless the server says that this one is still right. All who ask
   * during one sitting share one request, but it is no use to the next person.
   */
  refresh(user: CurrentUser, sitting: AbortSignal): Promise<void> {
    if (this.fetching?.sitting !== sitting) {
      const fetching = {
        sitting,
        user,
        end: this.fetch(user, sitting)
          .catch(this.report)
          .finally(() => {
            if (this.fetching === fetching) {
              this.fetching = undefined;
            }
          }),
      };
      this.fetching = fetching;
    } else if (this.fetching.user !== user) {
      // They have changed while it was under way, such as an owner who has just accepted the terms.
      this.fetching.user = user;
      this.fetching.end = this.fetching.end
        .then(() => this.correct(user, sitting))
        .catch(this.report);
    }
    return this.fetching.end;
  }

  get age(): number {
    return this.person === undefined ? Infinity : Math.abs(Date.now() - this.person.notedAt);
  }

  /** Nothing if there is no copy, if it is too old, or if it cannot say. */
  async answer(question: Question): Promise<object | undefined> {
    return (await this.current())?.answer(question);
  }

  /** What the copy knows, for whatever waits on this phone. */
  async current(): Promise<OfflineAnswers | undefined> {
    return (await this.isReadable()) ? this.answers : undefined;
  }

  /** Asking the server now would only make people wait. */
  get isServerSilent(): boolean {
    return performance.now() < this.silentUntil;
  }

  /** The server has answered, so pages are right again. */
  heard(): void {
    this.silentUntil = 0;
    this.shown.set(undefined);
  }

  /**
   * The server cannot be reached.
   *
   * @param patience Whether it was given up after some time, and not refused at once.
   */
  async unheard(patience: boolean): Promise<void> {
    if (patience) {
      this.silentUntil = performance.now() + SILENCE_MS;
    }
    if (await this.isReadable()) {
      this.shown.set(this.person?.heardAt);
    }
  }

  /**
   * The server has made a job from an appointment. Until the next copy this one has to say so, or somebody who loses the
   * signal again would begin the same work a second time. A copy that is on its way may be from before, so it does not
   * count, and whoever calls this has to ask for another one.
   */
  async learnStarted(job: ServiceRecord, appointmentId: string): Promise<void> {
    const { departures, userId } = this;
    this.news++;
    this.fetching = undefined;
    const isOver = () => departures !== this.departures;
    const folder = userId === undefined ? undefined : await this.folders.of(userId);
    await this.step(async () => {
      const answers = isOver() ? undefined : await this.answers;
      if (folder !== undefined && answers !== undefined && !isOver()) {
        await this.keep(folder, answers.withStarted(job, appointmentId));
      }
    }).catch((error: unknown) => {
      // The phone may have no room for it.
      this.errors.handleError(error);
    });
  }

  /** What was not sent stays in the folder. */
  async forget(): Promise<void> {
    const { userId } = this;
    this.departures++;
    this.userId = undefined;
    this.person = undefined;
    this.answers = undefined;
    this.shown.set(undefined);
    this.whole.set(true);
    if (userId !== undefined) {
      const folder = await this.folders.of(userId);
      await this.step(() => Promise.all([folder.delete(PERSON), folder.delete(COPY)]));
    }
  }

  private step<Result>(work: () => Promise<Result>): Promise<Result> {
    const result = this.lastStep.then(work);
    this.lastStep = result.catch(() => undefined);
    return result;
  }

  private async fetch(user: CurrentUser, sitting: AbortSignal): Promise<void> {
    const { departures, news } = this;
    const isOver = () =>
      this.app.destroyed || sitting.aborted || departures !== this.departures || news !== this.news;
    if (this.userId !== user.id) {
      await this.remember(user.id);
      if (isOver()) {
        return;
      }
      this.userId = user.id;
    }
    // An app from before there were appointments has kept a copy without its day. "Nothing new" would leave it so.
    const etag = (await this.answers)?.copy.day === undefined ? undefined : this.person?.etag;
    // Asking for a folder that is deleted would make a new one, with a new key.
    const folder = isOver() ? undefined : await this.folders.of(user.id);
    if (folder === undefined || isOver()) {
      return;
    }
    try {
      const answer = await whileSignedIn(
        sitting,
        this.http.get<Copy>(apiUrl('/offline-copy'), {
          observe: 'response',
          headers: etag ? { 'If-None-Match': etag } : {},
          timeout: FETCH_TIMEOUT_MS,
        }),
      );
      const body = answer?.body;
      if (!body || isOver()) {
        return;
      }
      // The clock goes on while the phone is busy, and midnight may pass.
      const made = Date.parse(answer.headers.get('Date') ?? '');
      const day = dayIn(user.shop.timeZone, Number.isNaN(made) ? this.clock.now() : made);
      await this.step(async () => {
        if (!isOver()) {
          this.whole.set(body.complete);
          await this.keep(folder, new OfflineAnswers({ ...body, day }, user));
        }
      });
      await this.hear(folder, user, answer.headers.get('ETag'), isOver);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === NOT_MODIFIED) {
        await this.hear(folder, user, etag ?? null, isOver);
        return;
      }
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      // The old copy stays. The next time the app comes to the front it asks again.
    }
  }

  private hear(
    folder: PersonFolder,
    user: CurrentUser,
    etag: string | null,
    isOver: () => boolean,
  ): Promise<void> {
    this.confirmed.update((count) => count + 1);
    const now = Date.now();
    const person = { user, etag, heardAt: this.clock.now(), notedAt: now, seenAt: now };
    return this.note(folder, person, isOver);
  }

  private async correct(user: CurrentUser, sitting: AbortSignal): Promise<void> {
    const { departures } = this;
    const isOver = () => sitting.aborted || departures !== this.departures;
    const folder = isOver() ? undefined : await this.folders.of(user.id);
    const { person } = this;
    if (folder !== undefined && person !== undefined) {
      await this.note(folder, { ...person, user }, isOver);
    }
  }

  private note(folder: PersonFolder, person: Person, isOver: () => boolean): Promise<void> {
    return this.step(async () => {
      if (!isOver()) {
        this.person = person;
        await folder.write(PERSON, new Blob([JSON.stringify(person)]));
      }
    });
  }

  private async load(folder: PersonFolder, me: CurrentUser): Promise<OfflineAnswers | undefined> {
    const copy = parse(await folder.read(COPY)) as KeptCopy | undefined;
    this.whole.set(copy?.complete ?? true);
    return copy && new OfflineAnswers(copy, me);
  }

  private keep(folder: PersonFolder, answers: OfflineAnswers): Promise<void> {
    this.answers = Promise.resolve(answers);
    return folder.write(COPY, new Blob([JSON.stringify(answers.copy)]));
  }

  private async isReadable(): Promise<boolean> {
    const { person, userId, departures } = this;
    if (person === undefined || userId === undefined) {
      return false;
    }
    const now = Date.now();
    if (now < person.seenAt - CORRECTION_MS || now - person.notedAt >= READABLE_MS) {
      await this.forget();
      return false;
    }
    if (now - person.seenAt >= SEEN_EVERY_MS) {
      const isOver = () => departures !== this.departures || this.person !== person;
      // Nobody waits for it.
      this.folders
        .of(userId)
        .then((folder) => this.note(folder, { ...person, seenAt: now }, isOver))
        .catch((error: unknown) => {
          this.errors.handleError(error);
        });
    }
    return true;
  }
}

function parse(file: ArrayBuffer | undefined): unknown {
  return file && JSON.parse(new TextDecoder().decode(file));
}
