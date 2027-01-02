import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { filter, firstValueFrom, fromEvent, merge, Observable, Subject, takeUntil } from 'rxjs';
import { arrival } from '../../core/api/arrival';
import { FilesApi } from '../../core/api/files-api';
import { Attachment, AttachmentKind } from '../../core/api/models';
import { isOutcomeUnknown, passesByItself, Problem, toProblem } from '../../core/api/problem';
import { newRequestKey } from '../../core/api/request-key';
import { OUTBOX } from '../../core/device/outbox';
import { TextKey } from '../../core/i18n/text-key';
import { Session } from '../../core/session/session';
import { prepare } from './prepare';
import { UnsentNote } from './unsent-note';

/** What files are added to, and where a person sees them. */
export interface Place {
  readonly vehicleId: string;
  readonly serviceRecordId?: string;
  readonly plate: string;
  /** The page that shows them. It also tells two places apart. */
  readonly address: string;
}

/** A file on its way to the server. Once it is saved it is not here any more. */
export interface Upload {
  readonly id: number;
  readonly place: Place;
  readonly kind: AttachmentKind;
  /** Counts the files that were chosen for a place, because photos of a phone often share a name. */
  readonly number: number;
  readonly fileName: string;
  readonly step: 'preparing' | 'waiting' | 'sending' | 'checking' | 'failed';
  /** How much has been sent, in percent. */
  readonly progress: number;
  readonly preview?: ImageBitmap;
  /** Why it will never be accepted as it is. */
  readonly refused?: TextKey;
  /** Why it was not accepted now. */
  readonly problem?: Problem;
}

interface Tally {
  readonly chosen: number;
  readonly saved: number;
}

/** They concern every file, so the first one to meet them stops all. */
const NOT_NOW: readonly Problem['code'][] = [
  'RATE_LIMITED',
  'STORAGE_FULL',
  'UPLOADS_UNAVAILABLE',
  'OUTBOX_FULL',
  'PHONE_FULL',
];
/** Until the next attempt without a signal, in seconds. */
const PAUSES = [5, 15, 30, 60];
/** The server answers, but the file does not get through. After this many times it makes room for the next one. */
const ATTEMPTS = 3;
/** Enough to find a file that has just been saved. */
const NEWEST = 50;

/**
 * Sends files one after the other, also while the person is on another page. A file stays here until the
 * server has confirmed it, so what is not in the list of a vehicle or a job is either here or was given up
 * by hand. They live in memory: whoever closes the page is asked first, and told afterwards.
 */
@Injectable({ providedIn: 'root' })
export class Uploads {
  private readonly filesApi = inject(FilesApi);
  private readonly session = inject(Session);
  private readonly note = inject(UnsentNote);
  private readonly outbox = inject(OUTBOX);

  private readonly uploads = signal<readonly Upload[]>([]);
  private readonly tallies = signal<Readonly<Partial<Record<string, Tally>>>>({});
  private readonly stop = signal<Problem | undefined>(undefined);
  private readonly chosen = new Map<number, File>();
  private readonly prepared = new Map<number, { readonly file: Blob; readonly key: string }>();
  /** Files that may have been saved although no answer came, with the attempts that failed since. */
  private readonly doubtful = new Map<number, number>();
  private readonly givenUp = new Subject<number>();
  private readonly arrived = new Subject<Attachment>();
  private readonly claimed = new Set<string>();
  private lastId = 0;
  private preparing = false;
  private sending = false;
  private paused = false;
  private pauses = 0;
  private timer?: ReturnType<typeof setTimeout>;

  /** Why nothing is being sent at the moment. */
  readonly obstacle = computed(() =>
    this.uploads().some(({ step }) => step !== 'failed') ? this.stop() : undefined,
  );
  /** Everything that would be lost with the page. */
  readonly unsent = computed(() => this.uploads().filter(({ refused }) => refused === undefined));
  /** Every file that the server has confirmed. */
  readonly saved: Observable<Attachment> = this.arrived;

  constructor() {
    effect(() => {
      if (this.session.status() === 'anonymous') {
        this.clear();
      }
    });
    effect((onCleanup) => {
      if (this.unsent().length > 0) {
        const warn = (event: BeforeUnloadEvent) => {
          // The page of someone who is no longer signed in has to go.
          if (!this.session.sitting.aborted) {
            event.preventDefault();
          }
        };
        window.addEventListener('beforeunload', warn);
        onCleanup(() => {
          window.removeEventListener('beforeunload', warn);
        });
      }
    });
    // A phone sends nothing while it is locked, and its timers stand still.
    const back = merge(
      fromEvent(window, 'online'),
      fromEvent(document, 'visibilitychange').pipe(filter(() => !document.hidden)),
    ).subscribe(() => {
      const problem = this.stop();
      if (this.paused && problem !== undefined && passesByItself(problem)) {
        this.goOn();
      }
    });
    inject(DestroyRef).onDestroy(() => {
      back.unsubscribe();
      clearTimeout(this.timer);
    });
  }

  of({ address }: Place): readonly Upload[] {
    return this.uploads().filter(({ place }) => place.address === address);
  }

  /** How many of the files that were chosen last for this place are saved by now. */
  tallyOf({ address }: Place): Tally | undefined {
    return this.tallies()[address];
  }

  /** Call it when nobody looks at the place any more. What was saved there is old news after that. */
  leave(place: Place): void {
    if (this.of(place).length === 0) {
      this.tallies.update((tallies) => ({ ...tallies, [place.address]: undefined }));
    }
  }

  add(place: Place, kind: AttachmentKind, files: readonly File[]): void {
    const running = this.of(place).length > 0 ? this.tallyOf(place) : undefined;
    const { chosen, saved } = running ?? { chosen: 0, saved: 0 };
    const added = files.map((file, index): Upload => {
      const id = ++this.lastId;
      this.chosen.set(id, file);
      return {
        id,
        place,
        kind,
        number: chosen + index + 1,
        fileName: file.name,
        step: 'preparing',
        progress: 0,
      };
    });
    this.count(place, { chosen: chosen + files.length, saved });
    this.uploads.update((uploads) => [...uploads, ...added]);
    this.note.dismiss(place.address);
    this.remember();
    void this.prepareAll();
    this.goOn();
  }

  /** Tries again at once, also what the server has refused. */
  retry(id?: number): void {
    if (id !== undefined) {
      if (this.doubtful.has(id)) {
        this.doubtful.set(id, 0);
      }
      this.change(id, { step: 'waiting', progress: 0, problem: undefined });
    }
    this.goOn();
  }

  /** Takes a file out of the queue, also one that is being sent. */
  giveUp(id: number): void {
    const upload = this.uploads().find((candidate) => candidate.id === id);
    if (upload !== undefined) {
      const { chosen, saved } = this.tallyOf(upload.place) ?? { chosen: 1, saved: 0 };
      this.count(upload.place, { chosen: chosen - 1, saved });
      this.forget(id);
      this.givenUp.next(id);
    }
  }

  /** One at a time, or a phone would hold six large photos in its memory at once. */
  private async prepareAll(): Promise<void> {
    if (this.preparing) {
      return;
    }
    this.preparing = true;
    for (let next = this.next('preparing'); next !== undefined; next = this.next('preparing')) {
      const { id } = next;
      const file = this.chosen.get(id);
      const result = file && (await prepare(file));
      this.chosen.delete(id);
      if (result === undefined || 'refused' in result) {
        this.change(id, { step: 'failed', refused: result?.refused ?? 'files.unreadable' });
      } else if (this.uploads().some((upload) => upload.id === id)) {
        const { fileName, preview } = result;
        this.prepared.set(id, { file: result.file, key: newRequestKey() });
        this.change(id, { step: 'waiting', fileName, preview });
        void this.sendAll();
      }
    }
    this.preparing = false;
  }

  /** One at a time as well: the server takes three from one address, which a whole workshop may share. */
  private async sendAll(): Promise<void> {
    if (this.sending) {
      return;
    }
    this.sending = true;
    for (
      let next = this.next('waiting');
      next !== undefined && !this.paused;
      next = this.next('waiting')
    ) {
      await this.send(next);
    }
    this.sending = false;
  }

  private async send(upload: Upload): Promise<void> {
    const { id, place, kind, fileName } = upload;
    const { sitting } = this.session;
    const calledOff = merge(
      fromEvent(sitting, 'abort'),
      this.givenUp.pipe(filter((gone) => gone === id)),
    );
    const prepared = this.prepared.get(id);
    if (prepared === undefined) {
      this.change(id, { step: 'failed', refused: 'files.unreadable' });
      return;
    }
    const { file, key } = prepared;
    this.change(id, { step: 'sending', progress: 0 });
    let answers = false;
    try {
      let attachment: Attachment | null | undefined;
      if (this.doubtful.has(id)) {
        attachment = await this.find(place, file, calledOff);
        answers = true;
        this.stop.set(undefined);
      }
      if (attachment === undefined && this.uploads().some((candidate) => candidate.id === id)) {
        if (this.outbox === null) {
          // On a phone it goes into the queue first, which needs neither a signal nor a session that is fresh.
          await this.session.freshen();
        }
        const { vehicleId, serviceRecordId } = place;
        attachment = await arrival(
          this.filesApi
            .add({ vehicleId, serviceRecordId, kind, fileName }, file, key)
            .pipe(takeUntil(calledOff)),
          (progress) => {
            this.change(id, { step: progress === 100 ? 'checking' : 'sending', progress });
          },
        );
      }
      if (attachment) {
        this.finish(upload, attachment);
      }
    } catch (error) {
      if (!sitting.aborted) {
        this.fail(id, toProblem(error), answers);
      }
    }
  }

  private finish({ id, place }: Upload, attachment: Attachment): void {
    this.claimed.add(attachment.id);
    this.pauses = 0;
    this.stop.set(undefined);
    const { chosen, saved } = this.tallyOf(place) ?? { chosen: 1, saved: 0 };
    this.count(place, { chosen, saved: saved + 1 });
    this.forget(id);
    this.arrived.next(attachment);
  }

  /** @param answers Whether the server has answered a moment ago, so that a missing signal is not the reason. */
  private fail(id: number, problem: Problem, answers: boolean): void {
    if (isOutcomeUnknown(problem)) {
      const attempts = (this.doubtful.get(id) ?? 0) + (answers ? 1 : 0);
      this.doubtful.set(id, attempts);
      if (attempts >= ATTEMPTS) {
        this.stop.set(undefined);
        this.change(id, { step: 'failed', problem });
      } else {
        this.pause(id, problem);
      }
    } else if (NOT_NOW.includes(problem.code)) {
      this.pause(id, problem);
    } else {
      this.stop.set(undefined);
      this.change(id, { step: 'failed', problem });
    }
  }

  private pause(id: number, problem: Problem): void {
    this.change(id, { step: 'waiting', progress: 0 });
    this.stop.set(problem);
    this.paused = true;
    clearTimeout(this.timer);
    if (passesByItself(problem)) {
      const seconds = problem.retryAfterSeconds ?? 0;
      const pause = Math.max(seconds, PAUSES[Math.min(this.pauses, PAUSES.length - 1)]);
      this.pauses++;
      this.timer = setTimeout(() => {
        this.goOn();
      }, pause * 1000);
    }
  }

  private goOn(): void {
    clearTimeout(this.timer);
    this.paused = false;
    void this.sendAll();
  }

  /**
   * The answer to a file may have been lost. Its key keeps it from being saved twice, but looking first
   * spares a weak signal from sending it all again. The photos of one phone may share a name, but hardly ever
   * their exact size.
   */
  private async find(
    { vehicleId, serviceRecordId }: Place,
    file: Blob,
    calledOff: Observable<unknown>,
  ): Promise<Attachment | undefined> {
    const page = await firstValueFrom(
      this.filesApi.list({ vehicleId, serviceRecordId, size: NEWEST }).pipe(takeUntil(calledOff)),
      { defaultValue: undefined },
    );
    return page?.items.find(
      ({ id, contentType, sizeBytes, uploadedBy }) =>
        sizeBytes === file.size &&
        contentType === file.type &&
        uploadedBy.id === this.session.user()?.id &&
        !this.claimed.has(id),
    );
  }

  private next(step: Upload['step']): Upload | undefined {
    return this.uploads().find((upload) => upload.step === step);
  }

  private change(id: number, change: Partial<Upload>): void {
    this.uploads.update((uploads) =>
      uploads.map((upload) => (upload.id === id ? { ...upload, ...change } : upload)),
    );
    if (change.refused !== undefined) {
      this.remember();
    }
  }

  private count({ address }: Place, tally: Tally): void {
    this.tallies.update((tallies) => ({ ...tallies, [address]: tally }));
  }

  private forget(id: number): void {
    this.uploads.update((uploads) => uploads.filter((upload) => upload.id !== id));
    this.chosen.delete(id);
    this.prepared.delete(id);
    this.doubtful.delete(id);
    this.remember();
  }

  /** So that a page that the phone has closed can say what it did not save. */
  private remember(): void {
    this.note.write(this.unsent().map(({ place }) => place.address));
  }

  /** The files belong to whoever has chosen them, and not to the next person here. */
  private clear(): void {
    clearTimeout(this.timer);
    this.uploads.set([]);
    this.tallies.set({});
    this.stop.set(undefined);
    this.chosen.clear();
    this.prepared.clear();
    this.doubtful.clear();
    this.claimed.clear();
    this.paused = false;
    this.pauses = 0;
    if (['signed-out', 'account-deleted'].includes(this.session.endReason() ?? '')) {
      this.note.clear();
    }
  }
}
