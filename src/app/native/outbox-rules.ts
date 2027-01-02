import { HttpErrorResponse } from '@angular/common/http';
import { Appointment, JobTemplateSummary, ServiceRecord } from '../core/api/models';
import { Problem, toProblem } from '../core/api/problem';
import { sameLines, Work, workOf } from '../core/api/work';
import { Replaced } from '../core/device/outbox';
import { isFinished, startedWith } from './planned-work';
import {
  ChangedWork,
  Entry,
  entryOf,
  isWaitingId,
  shownWork,
  State,
  WaitingJob,
} from './waiting-work';
import { Changes, changesBetween, join, Joined, withChanges } from './work-changes';

/** The server remembers a key for 30 days. The rest is for clocks and for slow lines. */
const REMEMBERED_MS = 28 * 24 * 60 * 60_000;
/** So long the server may fail at one entry before a person has to look at it. */
const FAILING_MS = 24 * 60 * 60_000;
const MAYBE_SENT: Problem = { code: 'MAYBE_SENT', fieldErrors: [] };

/** They concern everything that waits, not the entry that has met them. */
const NOT_NOW: readonly string[] = [
  'RATE_LIMITED',
  'UNAUTHENTICATED',
  'SESSION_ENDED',
  'CLIENT_TOO_OLD',
];

/** Everything that one person has not sent yet, in the order they made it. */
export interface Queue {
  readonly entries: readonly Entry[];
  /** Texts that were replaced, until the person has read them. */
  readonly notes: readonly Replaced[];
  /** The jobs that have arrived, under the ids that they had here. */
  readonly arrived: ReadonlyMap<string, string>;
}

export const EMPTY: Queue = { entries: [], notes: [], arrived: new Map() };

/**
 * What becomes of the queue when something happens. This is the table of ADR 0017, section "The queue", one function for
 * each of its rows, and the only place that changes the state of an entry. It knows neither files nor a server.
 *
 * All of it rests on one thing: whether the server may have an entry. If not, its key is unused, so whatever is written
 * about the same job goes into it. If so, that stands behind it, as an entry of its own.
 */
const MAY_HAVE_ARRIVED: readonly State[] = ['sent', 'unclear'];

/** What an answer says about the entry that was sent. */
/** `no-photos` holds up every photo, maybe for days, and nothing else. */
export type Verdict = 'refused' | 'stale' | 'unclear' | 'later' | 'no-photos' | 'not-now';

export function verdictOn(error: HttpErrorResponse): Verdict {
  const problem = toProblem(error);
  // None, or one that nobody can read although its status is good.
  if (error.status < 400 || NOT_NOW.includes(problem.code)) {
    return 'not-now';
  }
  if (problem.code === 'UPLOADS_UNAVAILABLE') {
    return 'no-photos';
  }
  if (error.status >= 500 && problem.code !== 'STORAGE_FULL') {
    return 'later';
  }
  if (problem.code === 'STALE_VERSION') {
    return 'stale';
  }
  // Not from the API, so it says nothing about what the API has done.
  return problem.code === 'UNEXPECTED' ? 'unclear' : 'refused';
}

// What a person does

/** Sent again by a form that has heard nothing, it is there already. */
export function save(queue: Queue, entry: Entry): Queue {
  if (find(queue, entry.id) !== undefined) {
    return queue;
  }
  const placed = { ...entry, order: (queue.entries.at(-1)?.order ?? 0) + 1 };
  if (placed.kind !== 'change') {
    return { ...queue, entries: [...queue.entries, placed] };
  }
  const { recordId, before, basis } = placed;
  const known = before === undefined ? queue : caughtUp(queue, recordId, before);
  // Whatever is ahead of it will have changed the job by then. And if the form has shown the job with something that waited
  // then and does not any more, it may have hidden what a colleague wrote. Loading the job again finds out.
  const isAsKnown =
    before !== undefined && Object.keys(changesBetween(workOf(before), basis)).length === 0;
  const next = isAsKnown && workFor(known, recordId) === undefined ? before : undefined;
  return tidy({ ...known, entries: [...known.entries, { ...placed, before: next }] });
}

export function retry(queue: Queue, id: string, now: number): Queue {
  const entry = find(queue, id);
  switch (entry?.state) {
    case 'refused':
      return tidy(put(queue, { ...entry, ...UNUSED }));
    case 'unclear':
      return put(queue, { ...entry, ...UNUSED, state: 'sent', sentSince: now });
    default:
      return queue;
  }
}

export function chooseLines(queue: Queue, id: string, whose: 'mine' | 'theirs'): Queue {
  const entry = find(queue, id);
  if (entry?.kind !== 'change' || entry.theirs === undefined) {
    return queue;
  }
  const { lines, ...others } = entry.changes;
  const decided: ChangedWork = {
    ...entry,
    // The person has seen theirs.
    basis: { ...entry.basis, lines: workOf(entry.theirs).lines },
    changes: whose === 'mine' ? { ...others, lines } : others,
  };
  return putInto(put(queue, decided), id, entry.theirs);
}

/** What is under way or has got no answer cannot be given up: nobody could say whether it is gone. */
export function giveUp(queue: Queue, id: string): Queue {
  const entry = find(queue, id);
  if (entry === undefined || entry.state === 'sent') {
    return queue;
  }
  // Nothing that was meant for a new job has anywhere to go without it.
  return entry.kind === 'new'
    ? without(queue, ({ recordId }) => recordId === entry.recordId)
    : without(queue, (other) => other === entry);
}

export function closeNotes(queue: Queue, recordId: string): Queue {
  return { ...queue, notes: queue.notes.filter((note) => !isSame(queue, note.recordId, recordId)) };
}

// What the queue does

/**
 * The first that can go. The entries of one job go one after the other, and a photo after its job. The jobs of one car
 * keep their order as well: the server would refuse the older one for its kilometres once the newer one is there.
 *
 * @param isPassed The server has just failed at it or takes no photos, so it has to wait for the next round.
 */
export function nextToSend(queue: Queue, isPassed: (entry: Entry) => boolean): Entry | undefined {
  return queue.entries.find(
    (entry) =>
      (entry.state === 'waits' || entry.state === 'sent') &&
      !isPassed(entry) &&
      (entry.kind === 'photo' || !isBehindPassed(queue, entry, isPassed)) &&
      (entry.kind === 'new' ||
        ((entry.recordId === undefined || !isWaitingId(realId(queue, entry.recordId))) &&
          (entry.kind === 'photo' || workAheadOf(queue, entry) === undefined))),
  );
}

/** Before it goes out. From here on the server may have it. */
export function send(queue: Queue, id: string, now: number): Queue {
  const entry = find(queue, id);
  if (entry?.state === 'waits') {
    return put(queue, { ...entry, state: 'sent', sentSince: now });
  }
  // The server may have it and no longer know its key, so it would make it a second time.
  return entry?.state === 'sent' && now - (entry.sentSince ?? now) > REMEMBERED_MS
    ? unclear(queue, id, MAYBE_SENT)
    : queue;
}

/**
 * Puts a change into the newest version of its job. The texts that it replaces are noted. Lines that both have changed become a
 * question.
 */
export function putInto(queue: Queue, id: string, latest: ServiceRecord): Queue {
  const entry = find(queue, id);
  if (entry?.kind !== 'change') {
    return queue;
  }
  const { basis, shown } = entry;
  const { work, changes, replaced, linesDiffer } = join(basis, entry.changes, latest);
  if (linesDiffer) {
    return tidy(put(queue, { ...entry, ...UNUSED, state: 'asks', theirs: latest }));
  }
  const mechanicName =
    work.mechanicId === latest.mechanic.id ? latest.mechanic.fullName : shown.mechanic.fullName;
  const joined: ChangedWork = {
    ...entry,
    ...UNUSED,
    before: latest,
    basis: workOf(latest),
    changes,
    shown: shownWork(latest, work, {
      mechanicName,
      now: Date.parse(shown.updatedAt),
      types: typesIn(latest, shown),
    }),
    theirs: undefined,
  };
  return noted(put(queue, joined), entry.recordId, replaced);
}

// What the server says

export function done(queue: Queue, id: string, answerId: string): Queue {
  const entry = find(queue, id);
  const rest = without(queue, (other) => other === entry);
  return entry?.kind === 'new'
    ? { ...rest, arrived: new Map([...queue.arrived, [entry.recordId, answerId]]) }
    : rest;
}

/** Somebody else was faster. The job is loaded again before the next try. */
export function stale(queue: Queue, id: string): Queue {
  const entry = find(queue, id);
  return entry?.kind === 'change'
    ? tidy(put(queue, { ...entry, ...UNUSED, before: undefined }))
    : queue;
}

/** @param isAtForm The form that has just made it is still open and shows it, so the person has it there. */
export function refused(queue: Queue, id: string, problem: Problem, isAtForm: boolean): Queue {
  const entry = find(queue, id);
  if (entry === undefined) {
    return queue;
  }
  const isAlone =
    entry.kind !== 'new' ||
    queue.entries.every((other) => other === entry || other.recordId !== entry.recordId);
  return isAtForm && isAlone
    ? without(queue, (other) => other === entry)
    : tidy(put(queue, { ...entry, ...UNUSED, state: 'refused', problem }));
}

/** The server has failed at it, so it may have it or not. The jobs of the same car wait for it, but not for ever. */
export function failed(queue: Queue, id: string, problem: Problem, now: number): Queue {
  const entry = find(queue, id);
  if (entry === undefined || problem.code !== 'INTERNAL_ERROR') {
    return queue;
  }
  const { failingSince = now } = entry;
  return now - failingSince > FAILING_MS
    ? unclear(queue, id, MAYBE_SENT)
    : put(queue, { ...entry, failingSince });
}

/**
 * The server takes no photos at the moment and has done nothing with this one, so it waits as if it had never been tried,
 * for as long as it takes. If an answer to an earlier try got lost, that stays open: the server says the same about a photo
 * that it has.
 *
 * @param isFirst It was not tried before.
 */
export function heldUp(queue: Queue, id: string, isFirst: boolean): Queue {
  const entry = find(queue, id);
  if (entry === undefined || (!isFirst && entry.failingSince === undefined)) {
    return queue;
  }
  return put(queue, { ...entry, ...(isFirst ? UNUSED : { failingSince: undefined }) });
}

export function unclear(queue: Queue, id: string, problem: Problem): Queue {
  const entry = find(queue, id);
  return entry === undefined ? queue : put(queue, { ...entry, state: 'unclear', problem });
}

/**
 * After a start. The phone may have stopped the app between two files.
 *
 * @param isKept Whether there is a file of this entry, even if it cannot be read just now.
 */
export function resume(queue: Queue, isKept: (id: string) => boolean): Queue {
  const problem: Problem = { code: 'SERVICE_RECORD_NOT_FOUND', fieldErrors: [] };
  const entries = queue.entries.map((entry): Entry => {
    const isLeftOver =
      isHomeless(queue, entry) && !(entry.recordId && isKept(entryOf(entry.recordId)));
    return isLeftOver ? { ...entry, ...UNUSED, state: 'refused', problem } : entry;
  });
  return tidy({ ...queue, entries });
}

function isBehindPassed(queue: Queue, entry: Entry, isPassed: (entry: Entry) => boolean): boolean {
  return queue.entries.some(
    (other) =>
      other.kind !== 'photo' &&
      other.order < entry.order &&
      other.vehicle.id === entry.vehicle.id &&
      isPassed(other),
  );
}

// What can be asked

/** A new job that is neither here nor on the server. */
export function isGivenUp(queue: Queue, recordId: string): boolean {
  return (
    isWaitingId(realId(queue, recordId)) &&
    !queue.entries.some((entry) => entry.kind === 'new' && entry.recordId === recordId)
  );
}

/** Its job was given up. */
export function isHomeless(queue: Queue, { kind, recordId }: Entry): boolean {
  return kind !== 'new' && recordId !== undefined && isGivenUp(queue, recordId);
}

export function find(queue: Queue, id: string): Entry | undefined {
  return queue.entries.find((entry) => entry.id === id);
}

/** The id on the server, or the same one if it is not there yet. */
export function realId(queue: Queue, id: string): string {
  return queue.arrived.get(id) ?? id;
}

export function isSame(queue: Queue, one: string | undefined, other: string): boolean {
  return one !== undefined && realId(queue, one) === realId(queue, other);
}

/** What waits for a job, the newest last. */
export function allWorkFor(queue: Queue, recordId: string): WaitingJob[] {
  return queue.entries.filter(
    (entry): entry is WaitingJob =>
      entry.kind !== 'photo' && isSame(queue, entry.recordId, recordId),
  );
}

export function workFor(queue: Queue, recordId: string): WaitingJob | undefined {
  return allWorkFor(queue, recordId).at(-1);
}

export interface JobInQueue {
  readonly shown: ServiceRecord;
  readonly before?: ServiceRecord;
}

/** Every job once, however many entries it has, in the order in which they were begun. */
export function jobsIn(queue: Queue): JobInQueue[] {
  const jobs = queue.entries.filter(
    (entry): entry is WaitingJob =>
      entry.kind !== 'photo' && allWorkFor(queue, entry.recordId)[0] === entry,
  );
  return jobs.map((first) => {
    const { shown } = workFor(queue, first.recordId) ?? first;
    return first.kind === 'new' ? { shown } : { shown, before: { ...shown, ...asBefore(first) } };
  });
}

/** What decides to which list a job belongs, before anything was changed on this phone. */
function asBefore({ basis, shown }: ChangedWork): Partial<ServiceRecord> {
  const { status, serviceDate, mechanicId } = basis;
  return { status, serviceDate, mechanic: { ...shown.mechanic, id: mechanicId } };
}

/** The appointment from which a job was begun that waits here. */
export function appointmentOf(queue: Queue, recordId: string): string | undefined {
  const entry = allWorkFor(queue, recordId).find(({ kind }) => kind === 'new');
  return entry?.kind === 'new' ? entry.creation.appointmentId : undefined;
}

/** What waits for an appointment, one after the other as the server will get it. */
export function withWork(queue: Queue, appointment: Appointment): Appointment {
  return queue.entries.reduce((so, entry) => {
    switch (entry.kind) {
      case 'new':
        return entry.creation.appointmentId === so.id ? startedWith(so, entry.shown) : so;
      case 'change':
        return isSame(queue, so.serviceRecordId, entry.recordId) && isFinished(entry.changes.status)
          ? { ...so, status: 'DONE' }
          : so;
      case 'photo':
        return so;
    }
  }, appointment);
}

// Inside

const UNUSED = {
  state: 'waits',
  sentSince: undefined,
  failingSince: undefined,
  problem: undefined,
} as const;

function put(queue: Queue, entry: Entry): Queue {
  return {
    ...queue,
    entries: queue.entries.map((other) => (other.id === entry.id ? entry : other)),
  };
}

function without(queue: Queue, isGone: (entry: Entry) => boolean): Queue {
  return { ...queue, entries: queue.entries.filter((entry) => !isGone(entry)) };
}

function workAheadOf(queue: Queue, entry: ChangedWork): WaitingJob | undefined {
  return allWorkFor(queue, entry.recordId)
    .filter(({ order }) => order < entry.order)
    .at(-1);
}

/** What waits already knows the version that the form of the next one has shown, or that would count as news later. */
function caughtUp(queue: Queue, recordId: string, latest: ServiceRecord): Queue {
  const ahead = allWorkFor(queue, recordId);
  if (ahead.some(({ state }) => MAY_HAVE_ARRIVED.includes(state))) {
    return queue;
  }
  return ahead.reduce((so, entry) => {
    const known = entry.kind === 'change' ? (entry.theirs ?? entry.before) : undefined;
    return known !== undefined && known.version < latest.version
      ? putInto(so, entry.id, latest)
      : so;
  }, queue);
}

/** Those that nobody has read yet. */
function noted(queue: Queue, recordId: string, replaced: Joined['replaced']): Queue {
  const news = replaced.filter(
    (one) =>
      !queue.notes.some(
        (note) =>
          isSame(queue, note.recordId, recordId) &&
          note.field === one.field &&
          note.text === one.text,
      ),
  );
  return news.length === 0
    ? queue
    : { ...queue, notes: [...queue.notes, ...news.map((note) => ({ ...note, recordId }))] };
}

/**
 * Nothing stands behind an entry that the server does not have. It goes into it, and both leave together. Only lines whose
 * form had not shown those of the entry stay on their own, until the server has the rest and the person can be asked.
 */
function tidy(queue: Queue): Queue {
  for (const entry of queue.entries) {
    if (entry.kind !== 'change') {
      continue;
    }
    const ahead = workAheadOf(queue, entry);
    if (ahead === undefined || MAY_HAVE_ARRIVED.includes(ahead.state)) {
      continue;
    }
    const { changes, replaced, linesDiffer } = join(entry.basis, entry.changes, ahead.shown);
    const { lines, ...others } = changes;
    if (linesDiffer && Object.keys(others).length === 0) {
      continue;
    }
    const both = merged(ahead, { ...entry, changes: linesDiffer ? others : changes });
    const rest = linesDiffer
      ? put(queue, { ...entry, changes: { lines } })
      : without(queue, (other) => other === entry);
    const next = noted(put(rest, both), entry.recordId, replaced);
    const latest = both.kind === 'change' ? (both.theirs ?? both.before) : undefined;
    return tidy(latest === undefined ? next : putInto(next, both.id, latest));
  }
  return queue;
}

function merged(ahead: WaitingJob, { basis, changes, shown }: ChangedWork): WaitingJob {
  const both = {
    ...UNUSED,
    shown: shownWork(ahead.shown, withChanges(workOf(ahead.shown), changes), {
      mechanicName: ('mechanicId' in changes ? shown : ahead.shown).mechanic.fullName,
      now: Date.parse(shown.updatedAt),
      types: typesIn(ahead.shown, shown),
    }),
  };
  if (ahead.kind === 'new') {
    const { vehicleId } = ahead.creation;
    return {
      ...ahead,
      ...both,
      creation: { ...withChanges(ahead.creation, changes), vehicleId },
    };
  }
  // Counted from what the form has shown, which may be older than what is under the entry by now. Where it has shown the
  // text of the entry itself, nobody else's was replaced. The ticks are in the changes already, on top of those of the entry.
  const seen = (Object.keys(changes) as (keyof Work)[])
    .filter((field) => field !== 'jobTemplateIds' && !isOwn(field, basis, ahead.changes))
    .map((field) => [field, basis[field]]);
  return {
    ...ahead,
    ...both,
    basis: { ...ahead.basis, ...(Object.fromEntries(seen) as Partial<Work>) },
    changes: { ...ahead.changes, ...changes },
  };
}

/** Deleted ones may still have their name in an older version. */
export function typesIn(...records: readonly Partial<ServiceRecord>[]): JobTemplateSummary[] {
  return records.flatMap(({ jobTemplates = [] }) => jobTemplates);
}

function isOwn(field: keyof Work, basis: Work, changes: Changes): boolean {
  return (
    field in changes &&
    (field === 'lines'
      ? sameLines(basis.lines, changes.lines ?? [])
      : basis[field] === (changes[field] ?? undefined))
  );
}
