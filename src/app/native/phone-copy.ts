import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, ErrorHandler, inject, Injectable, signal } from '@angular/core';
import { apiUrl } from '../core/api/api-url';
import { CurrentUser } from '../core/api/models';
import { OfflineCopy } from '../core/device/offline-copy';
import { Folders } from './folders';
import { Copy, OfflineAnswers, Question } from './offline-answers';
import { PersonFolder } from './person-folder';
import { PhoneClock } from './phone-clock';
import { whileSignedIn } from './while-signed-in';

/** A long weekend. Whoever was removed or erased is gone from every phone after that (ADR 0017). */
const READABLE_MS = 72 * 60 * 60_000;
/** Phones correct their clock by themselves. More than this back means that somebody has turned it. */
const CORRECTION_MS = 60 * 60_000;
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
  private fetching?: { readonly sitting: AbortSignal; readonly end: Promise<void> };
  private silentUntil = 0;
  /** Goes up with everybody who leaves, so that nothing goes on for them. */
  private departures = 0;

  private readonly whole = signal(true);

  readonly asOf = this.shown.asReadonly();
  readonly complete = this.whole.asReadonly();

  /** Whoever was signed in here last, if their copy may still be read. */
  async remember(userId: string): Promise<CurrentUser | undefined> {
    const folder = await this.folders.of(userId);
    const person = parse(await folder.read(PERSON)) as Person | undefined;
    if (person === undefined) {
      return undefined;
    }
    this.userId = userId;
    this.person = person;
    if (!this.clock.isKnown) {
      // The server may have told it since, when this person signed in.
      this.clock.difference = person.heardAt - person.notedAt;
    }
    this.answers = this.load(folder);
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
        end: this.fetch(user, sitting)
          .catch((error: unknown) => {
            // The phone may have no room for it.
            this.errors.handleError(error);
          })
          .finally(() => {
            if (this.fetching === fetching) {
              this.fetching = undefined;
            }
          }),
      };
      this.fetching = fetching;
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
      await Promise.all([folder.delete(PERSON), folder.delete(COPY)]);
    }
  }

  private async fetch(user: CurrentUser, sitting: AbortSignal): Promise<void> {
    const { departures } = this;
    const isOver = () => this.app.destroyed || sitting.aborted || departures !== this.departures;
    if (this.userId !== user.id) {
      await this.remember(user.id);
      if (isOver()) {
        return;
      }
      this.userId = user.id;
    }
    const etag = (await this.answers) === undefined ? undefined : this.person?.etag;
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
      this.answers = Promise.resolve(new OfflineAnswers(body));
      this.whole.set(body.complete);
      await folder.write(COPY, new Blob([JSON.stringify(body)]));
      await this.note(folder, user, answer.headers.get('ETag'));
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === NOT_MODIFIED) {
        if (!isOver()) {
          await this.note(folder, user, etag ?? null);
        }
        return;
      }
      if (!(error instanceof HttpErrorResponse)) {
        throw error;
      }
      // The old copy stays. The next time the app comes to the front it asks again.
    }
  }

  private async note(folder: PersonFolder, user: CurrentUser, etag: string | null): Promise<void> {
    this.person = { user, etag, heardAt: this.clock.now(), notedAt: Date.now() };
    await folder.write(PERSON, new Blob([JSON.stringify(this.person)]));
  }

  private async load(folder: PersonFolder): Promise<OfflineAnswers | undefined> {
    const copy = parse(await folder.read(COPY)) as Copy | undefined;
    this.whole.set(copy?.complete ?? true);
    return copy && new OfflineAnswers(copy);
  }

  private async isReadable(): Promise<boolean> {
    if (this.person === undefined) {
      return false;
    }
    const age = Date.now() - this.person.notedAt;
    if (age > -CORRECTION_MS && age < READABLE_MS) {
      return true;
    }
    await this.forget();
    return false;
  }
}

function parse(file: ArrayBuffer | undefined): unknown {
  return file && JSON.parse(new TextDecoder().decode(file));
}
