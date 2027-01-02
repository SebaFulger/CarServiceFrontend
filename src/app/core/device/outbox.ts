import { HttpContextToken } from '@angular/common/http';
import { InjectionToken, Signal } from '@angular/core';
import { Observable } from 'rxjs';
import { ServiceRecord, UpdateServiceRecordRequest, WorkLineInput } from '../api/models';
import { Problem } from '../api/problem';
import { Work } from '../api/work';

/** Something that is saved on the phone and has yet to reach the server (ADR 0017). */
export interface Waiting {
  readonly id: string;
  readonly kind: 'new' | 'change' | 'photo';
  /** As in the address of its page, maybe one that the phone has made. A photo without one belongs to the vehicle. */
  readonly recordId?: string;
  readonly vehicle: { readonly id: string; readonly licensePlate: string };
  /** What was done, or the name of the file. */
  readonly text: string;
  /** When it was saved, in milliseconds by the clock of the server. */
  readonly since: number;
  /** `stopped` until a person decides. The others go by themselves. */
  readonly state: 'queued' | 'sending' | 'stopped';
  /** False once it was tried and nobody knows whether it has arrived. */
  readonly editable: boolean;
  /** It does not wait for a signal: the server takes no photos at the moment. */
  readonly isHeldUp?: boolean;
  /** Why it has stopped. */
  readonly problem?: Problem;
  /** Set if it has stopped because someone else has changed the lines too. */
  readonly lines?: {
    readonly mine: readonly WorkLineInput[];
    readonly theirs: readonly WorkLineInput[];
  };
}

/** What someone else had written and the phone has put its own text over. */
export interface Replaced {
  readonly recordId: string;
  readonly field: Exclude<
    keyof UpdateServiceRecordRequest,
    'jobTemplateIds' | 'lines' | 'version' | 'mileageOverrideReason'
  >;
  /** As the server had it, but for a mechanic the name. */
  readonly text: string;
}

/** The queue of a phone. It takes what is saved and sends it by itself. Pages only show it and pass on decisions. */
export interface Outbox {
  /** In the order they were made. Without what a form is still waiting for. */
  readonly entries: Signal<readonly Waiting[]>;
  /** Until a person has closed it. */
  readonly replaced: Signal<readonly Replaced[]>;
  /** The server has given an id to a job that had one of the phone. */
  readonly sent: Observable<{ readonly from: string; readonly to: string }>;
  /** How much other people have left on this phone. */
  readonly others: Signal<number>;
  /**
   * What a person has seen of a job besides what their form has shown them: what that form has sent and waits here although
   * it was refused, and what stood there before the changes that wait. None of it is news to them.
   *
   * @param record The job as the form has shown it.
   */
  seenOf(record: ServiceRecord): readonly Work[];
  /** The appointment from which a job was begun that is not on the server yet. The job itself does not say. */
  appointmentOf(recordId: string): string | undefined;
  /** True for a job of this phone that somebody has given up before it was on the server. */
  isGivenUp(recordId: string): boolean;
  /** Resolves when everything that was saved until now is written on the phone. */
  settled(): Promise<void>;
  retry(id: string): void;
  /**
   * For good, and with the photos that wait for it. Resolves to false if it has arrived in the meantime, or if nobody
   * knows whether it has.
   */
  giveUp(id: string): Promise<boolean>;
  chooseLines(id: string, whose: 'mine' | 'theirs'): Promise<void>;
  closeReplaced(recordId: string): void;
  /** Resolves to true if nothing is left. */
  sendAll(): Promise<boolean>;
  discardOthers(): Promise<void>;
}

/** Null in a browser, which saves on the server or not at all. */
export const OUTBOX = new InjectionToken<Outbox | null>('OUTBOX', { factory: () => null });

/** The job as its form has shown it, so that the queue can tell what the person has changed. */
export const SHOWN = new HttpContextToken<ServiceRecord | undefined>(() => undefined);

/** What the phone calls something new until the server gives it an id. */
export function hasIdOfPhone(id: string): boolean {
  return id.startsWith('waiting-');
}
