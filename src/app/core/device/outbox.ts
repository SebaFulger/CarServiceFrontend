import { InjectionToken, Signal } from '@angular/core';
import { Observable } from 'rxjs';
import { UpdateServiceRecordRequest, WorkLineInput } from '../api/models';
import { Problem } from '../api/problem';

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
    'lines' | 'version' | 'mileageOverrideReason'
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
  retry(id: string): void;
  /** For good, and with the photos that wait for it. */
  discard(id: string): Promise<void>;
  chooseLines(id: string, whose: 'mine' | 'theirs'): Promise<void>;
  closeReplaced(recordId: string): void;
  /** Resolves to true if nothing is left. */
  sendAll(): Promise<boolean>;
  discardOthers(): Promise<void>;
}

/** Null in a browser, which saves on the server or not at all. */
export const OUTBOX = new InjectionToken<Outbox | null>('OUTBOX', { factory: () => null });

/** What the phone calls something new until the server gives it an id. */
export function hasIdOfPhone(id: string): boolean {
  return id.startsWith('waiting-');
}
