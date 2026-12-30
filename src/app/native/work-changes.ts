import { ServiceRecord } from '../core/api/models';
import { sameLines, Work, workOf } from '../core/api/work';
import { Replaced } from '../core/device/outbox';

/**
 * Only what they have changed, as it lies in a file: a text that was emptied is `null`, because a file does not keep
 * `undefined`.
 */
export type Changes = { readonly [Field in keyof Work]?: Work[Field] | null };

const FIELDS = [
  'mechanicId',
  'serviceDate',
  'mileageKm',
  'description',
  'status',
  'warrantyNote',
] as const;

/** What a form has changed about the job that it was opened with. */
export function changesBetween(before: Work, after: Work): Changes {
  const changed = FIELDS.filter((field) => before[field] !== after[field]);
  return {
    ...Object.fromEntries(changed.map((field) => [field, after[field] ?? null])),
    ...(sameLines(before.lines, after.lines) ? {} : { lines: after.lines ?? [] }),
    // Not a field of the job, but why its kilometres are right. It goes with this change alone.
    ...(after.mileageOverrideReason === undefined
      ? {}
      : { mileageOverrideReason: after.mileageOverrideReason }),
  };
}

/** The result of putting changes into a job that somebody else has changed as well. */
export interface Joined {
  readonly work: Work;
  readonly replaced: readonly Omit<Replaced, 'recordId'>[];
  /** Both have changed the lines, and only a person can say which are right. */
  readonly linesDiffer: boolean;
}

/**
 * Puts the changes of this phone into the newest version, field by field. What arrives last wins, and the text of a
 * colleague that was replaced is told. The lines are one field together: the last ones would drop a colleague's part from
 * a bill, so nobody wins there (ADR 0017).
 *
 * @param was What the person had seen when they began.
 */
export function join(was: Work, changes: Changes, latest: ServiceRecord): Joined {
  const is = workOf(latest);
  const replaced = FIELDS.filter(
    (field) =>
      field in changes && is[field] !== was[field] && (is[field] ?? null) !== changes[field],
  );
  return {
    work: withChanges(is, changes),
    replaced: replaced.map((field) => ({
      field,
      text: field === 'mechanicId' ? latest.mechanic.fullName : String(is[field] ?? ''),
    })),
    linesDiffer:
      'lines' in changes &&
      !sameLines(is.lines, was.lines) &&
      !sameLines(is.lines, changes.lines ?? []),
  };
}

export function withChanges(work: Work, changes: Changes): Work {
  const changed = Object.entries(changes).map(([field, value]) => [field, value ?? undefined]);
  return { ...work, ...(Object.fromEntries(changed) as Partial<Work>) };
}
