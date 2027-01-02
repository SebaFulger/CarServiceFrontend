import { HttpErrorResponse } from '@angular/common/http';
import { RECORD } from '../../testing/records';
import { ServiceRecord } from '../core/api/models';
import { Problem } from '../core/api/problem';
import { workOf } from '../core/api/work';
import * as rules from './outbox-rules';
import { ChangedWork, Entry, NewWork, shownWork, State, WaitingPhoto } from './waiting-work';
import { Changes, withChanges } from './work-changes';

const JOB = 'waiting-new';
const DAY = 24 * 60 * 60_000;
const NOW = 100 * DAY;
const TOO_FEW: Problem = { code: 'MILEAGE_CONFLICT', fieldErrors: [] };
const FILTER = { kind: 'PART', description: 'Filtru', quantity: 1, unitPrice: 45 } as const;

const COMMON = {
  format: 1,
  order: 0,
  vehicle: RECORD.vehicle,
  since: 0,
  state: 'waits',
} as const;

const newJob: NewWork = {
  ...COMMON,
  id: 'new',
  kind: 'new',
  recordId: JOB,
  creation: { ...workOf(RECORD), vehicleId: RECORD.vehicle.id },
  shown: { ...RECORD, id: JOB, version: 0 },
};

function changeOf(id: string, changes: Changes, on: ServiceRecord = RECORD): ChangedWork {
  const work = withChanges(workOf(on), changes);
  const shown = shownWork(on, work, { mechanicName: on.mechanic.fullName, now: 0 });
  return {
    ...COMMON,
    id,
    kind: 'change',
    recordId: on.id,
    before: on,
    basis: workOf(on),
    changes,
    shown,
  };
}

const photo: WaitingPhoto = {
  ...COMMON,
  id: 'photo',
  kind: 'photo',
  recordId: JOB,
  attachmentKind: 'BEFORE',
  fileName: 'image.jpg',
  contentType: 'image/jpeg',
  sizeBytes: 1,
};

/** A queue with one entry in this state. */
function inState(state: State, entry: Entry = changeOf('first', { description: 'Ulei' })) {
  const queue = rules.save(rules.EMPTY, entry);
  const sent = rules.send(queue, entry.id, NOW);
  switch (state) {
    case 'waits':
      return queue;
    case 'sent':
      return sent;
    case 'refused':
      return rules.refused(sent, entry.id, TOO_FEW, false);
    case 'unclear':
      return rules.unclear(sent, entry.id, TOO_FEW);
    case 'asks': {
      const mine = rules.save(rules.EMPTY, changeOf('first', { lines: [FILTER] }));
      const theirs = { ...RECORD, version: 2, lines: [{ ...FILTER, quantity: 2, lineTotal: 90 }] };
      return rules.putInto(mine, 'first', theirs);
    }
  }
}

const statesOf = (queue: rules.Queue) => queue.entries.map(({ id, state }) => `${id} ${state}`);
const next = (queue: rules.Queue) => rules.nextToSend(queue, () => false)?.id;

/** Read it next to the table in ADR 0017, section "The queue". */
describe('the rules of the queue', () => {
  const behind = changeOf('second', { warrantyNote: '6 luni' });

  it.each<[State, string[]]>([
    ['waits', ['first waits']],
    ['sent', ['first sent', 'second waits']],
    ['refused', ['first waits']],
    ['asks', ['first asks']],
    ['unclear', ['first unclear', 'second waits']],
  ])('a further change of a job that %s', (state, expected) => {
    const queue = rules.save(inState(state), behind);

    expect(statesOf(queue)).toEqual(expected);
    expect(queue.entries.at(-1)).toMatchObject({ changes: { warrantyNote: '6 luni' } });
    // Sent once more by a form that has heard nothing, it changes nothing.
    expect(statesOf(rules.save(queue, behind))).toEqual(expected);
  });

  it.each<[State, string | undefined]>([
    ['waits', 'first'],
    ['sent', 'first'],
    ['refused', undefined],
    ['asks', undefined],
    ['unclear', undefined],
  ])('the turn of an entry that %s', (state, expected) => {
    expect(next(inState(state))).toBe(expected);
  });

  it.each<[State, string[]]>([
    ['waits', []],
    ['sent', ['first sent']],
    ['refused', []],
    ['asks', []],
    ['unclear', []],
  ])('giving up an entry that %s', (state, expected) => {
    expect(statesOf(rules.giveUp(inState(state), 'first'))).toEqual(expected);
  });

  it.each<[State, string[]]>([
    ['waits', ['first waits']],
    ['sent', ['first sent']],
    ['refused', ['first waits']],
    ['asks', ['first asks']],
    ['unclear', ['first sent']],
  ])('sending again an entry that %s', (state, expected) => {
    expect(statesOf(rules.retry(inState(state), 'first', NOW))).toEqual(expected);
  });

  describe('what stands behind an entry that was sent', () => {
    const queue = rules.save(inState('sent'), behind);

    it('has its turn after it, on the newest job', () => {
      expect(next(queue)).toBe('first');
      const after = rules.done(queue, 'first', RECORD.id);
      expect(next(after)).toBe('second');
      expect(after.entries).toMatchObject([{ before: undefined }]);
    });

    it.each([
      ['refused', () => rules.refused(queue, 'first', TOO_FEW, false)],
      ['stale', () => rules.stale(queue, 'first')],
    ])('goes into it when that is %s, because its key is unused', (_, answer) => {
      expect(answer().entries).toMatchObject([
        { id: 'first', state: 'waits', changes: { description: 'Ulei', warrantyNote: '6 luni' } },
      ]);
    });

    it('goes on alone when that is given up, or taken back by the form that is open', () => {
      const unclear = rules.unclear(queue, 'first', TOO_FEW);
      expect(next(unclear)).toBeUndefined();
      expect(next(rules.giveUp(unclear, 'first'))).toBe('second');
      expect(next(rules.refused(queue, 'first', TOO_FEW, true))).toBe('second');
    });
  });

  describe('a new job', () => {
    const correction = changeOf('second', { mileageKm: 143000 }, newJob.shown);

    it('goes before its photos and takes them with it when it is given up', () => {
      const queue = rules.save(inState('waits', newJob), photo);
      expect(next(queue)).toBe('new');
      expect(next(rules.done(queue, 'new', 'record-1'))).toBe('photo');
      expect(rules.giveUp(queue, 'new').entries).toEqual([]);
    });

    it('is corrected under its own key', () => {
      const queue = rules.save(inState('refused', newJob), correction);
      expect(queue.entries).toMatchObject([
        { id: 'new', kind: 'new', state: 'waits', creation: { mileageKm: 143000 } },
      ]);
    });

    it('stays with its reason if its form is open, but a photo already waits for it', () => {
      const alone = inState('sent', newJob);
      expect(rules.refused(alone, 'new', TOO_FEW, true).entries).toEqual([]);
      const queue = rules.refused(rules.save(alone, photo), 'new', TOO_FEW, true);
      expect(statesOf(queue)).toEqual(['new refused', 'photo waits']);
    });
  });

  it('keeps an entry that was first sent four weeks ago for a person to look at', () => {
    const queue = inState('sent');
    expect(statesOf(rules.send(queue, 'first', NOW + 27 * DAY))).toEqual(['first sent']);
    const later = rules.send(queue, 'first', NOW + 29 * DAY);
    expect(later.entries).toMatchObject([{ state: 'unclear', problem: { code: 'MAYBE_SENT' } }]);
  });

  describe('when the server fails at an entry', () => {
    const FAILURE: Problem = { code: 'INTERNAL_ERROR', fieldErrors: [] };
    const failedAt = (queue: rules.Queue, day: number, problem = FAILURE) =>
      rules.failed(queue, 'first', problem, NOW + day * DAY);

    it('a person may decide after a day, so that the next jobs of the car can go', () => {
      const queue = failedAt(inState('sent'), 0);
      expect(statesOf(failedAt(queue, 0.9))).toEqual(['first sent']);
      expect(failedAt(queue, 1.1).entries).toMatchObject([
        { state: 'unclear', problem: { code: 'MAYBE_SENT' } },
      ]);
    });

    it('what was before the first failure does not count, and nor does a server that is being repaired', () => {
      expect(statesOf(failedAt(inState('sent'), 3))).toEqual(['first sent']);
      const repaired: Problem = { code: 'UNAVAILABLE', fieldErrors: [] };
      const queue = failedAt(inState('sent'), 0, repaired);
      expect(statesOf(failedAt(queue, 3, repaired))).toEqual(['first sent']);
    });
  });

  describe('when the server takes no photos', () => {
    const onCar: WaitingPhoto = { ...photo, recordId: undefined };

    it('one that was never tried waits as before, however long it takes', () => {
      const queue = rules.heldUp(inState('sent', onCar), 'photo', true);

      expect(statesOf(queue)).toEqual(['photo waits']);
      expect(statesOf(rules.send(queue, 'photo', NOW + 60 * DAY))).toEqual(['photo sent']);
    });

    it('one whose answer got lost before may be there, and after four weeks a person looks', () => {
      const queue = rules.heldUp(inState('sent', onCar), 'photo', false);

      expect(statesOf(rules.send(queue, 'photo', NOW + 27 * DAY))).toEqual(['photo sent']);
      expect(statesOf(rules.send(queue, 'photo', NOW + 29 * DAY))).toEqual(['photo unclear']);
    });

    it('those days do not count as days on which it has failed at one', () => {
      const error: Problem = { code: 'INTERNAL_ERROR', fieldErrors: [] };
      const failing = rules.failed(inState('sent', onCar), 'photo', error, NOW);
      const held = rules.heldUp(failing, 'photo', false);

      const later = NOW + 3 * DAY;
      expect(statesOf(rules.failed(held, 'photo', error, later))).toEqual(['photo sent']);
      expect(statesOf(rules.failed(failing, 'photo', error, later))).toEqual(['photo unclear']);
    });
  });

  it.each([
    [0, undefined, 'not-now'],
    [200, undefined, 'not-now'],
    [429, 'RATE_LIMITED', 'not-now'],
    [426, 'CLIENT_TOO_OLD', 'not-now'],
    [401, 'SESSION_ENDED', 'not-now'],
    [503, 'UPLOADS_UNAVAILABLE', 'no-photos'],
    [500, 'INTERNAL_ERROR', 'later'],
    [502, undefined, 'later'],
    [507, 'STORAGE_FULL', 'refused'],
    [409, 'STALE_VERSION', 'stale'],
    [409, 'SOMETHING_NEW', 'refused'],
    [403, 'FORBIDDEN', 'refused'],
    // Something on the way has answered, so the server may have it.
    [403, undefined, 'unclear'],
  ])('takes %s %s for: %s', (status, code, verdict) => {
    const error = code === undefined ? '<html>' : { code, fieldErrors: [] };
    expect(rules.verdictOn(new HttpErrorResponse({ status, error }))).toBe(verdict);
  });

  describe('after a start', () => {
    it('puts together what the phone was just putting together when it stopped the app', () => {
      const [first] = inState('refused').entries;
      const queue = { ...rules.EMPTY, entries: [first, { ...behind, order: 2 }] };
      expect(rules.resume(queue, () => true).entries).toMatchObject([
        { id: 'first', state: 'waits', changes: { description: 'Ulei', warrantyNote: '6 luni' } },
      ]);
    });

    it('shows what is left of a job that is gone, but only if that is certain', () => {
      const queue = { ...rules.EMPTY, entries: [photo] };
      expect(rules.resume(queue, () => false).entries).toMatchObject([
        { state: 'refused', problem: { code: 'SERVICE_RECORD_NOT_FOUND' } },
      ]);
      // Its file is there, but the phone does not hand it out at the moment.
      expect(rules.resume(queue, (id) => id === 'new').entries).toEqual([photo]);
    });
  });
});
