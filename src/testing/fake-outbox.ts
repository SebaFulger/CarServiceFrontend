import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import { Outbox, Replaced, Waiting } from '../app/core/device/outbox';

/** The queue of a phone as a page sees it. A test puts into it what it needs. */
export class FakeOutbox implements Outbox {
  readonly entries = signal<readonly Waiting[]>([]);
  readonly replaced = signal<readonly Replaced[]>([]);
  readonly others = signal(0);
  readonly sent = new Subject<{ from: string; to: string }>();
  readonly seenOf = vi.fn<Outbox['seenOf']>().mockReturnValue([]);
  readonly appointmentOf = vi.fn<Outbox['appointmentOf']>().mockReturnValue(undefined);
  readonly isGivenUp = vi.fn<Outbox['isGivenUp']>().mockReturnValue(false);
  readonly settled = () => Promise.resolve();

  readonly retry = vi.fn<Outbox['retry']>();
  readonly chooseLines = vi.fn<Outbox['chooseLines']>().mockResolvedValue(undefined);
  readonly closeReplaced = vi.fn((recordId: string) => {
    this.replaced.update((notes) => notes.filter((note) => note.recordId !== recordId));
  });
  readonly giveUp = vi.fn((id: string) => {
    this.entries.update((entries) => entries.filter((entry) => entry.id !== id));
    return Promise.resolve(true);
  });
  readonly discardOthers = vi.fn(() => {
    this.others.set(0);
    return Promise.resolve();
  });
  readonly sendAll = vi.fn(() => {
    this.entries.set([]);
    return Promise.resolve(true);
  });
}

export const NEW_JOB: Waiting = {
  id: 'entry-new',
  kind: 'new',
  recordId: 'waiting-1',
  vehicle: { id: 'vehicle-logan', licensePlate: 'CJ12STF' },
  text: 'Schimb plăcuțe față',
  since: Date.parse('2026-12-21T12:05:00Z'),
  state: 'queued',
  editable: true,
};
export const CHANGE: Waiting = {
  ...NEW_JOB,
  id: 'entry-change',
  kind: 'change',
  recordId: 'record-oil',
  text: 'Schimb ulei și filtre',
};
export const WAITING_PHOTO: Waiting = {
  ...NEW_JOB,
  id: 'entry-photo',
  kind: 'photo',
  text: 'image.jpg',
};
