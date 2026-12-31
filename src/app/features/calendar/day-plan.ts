import {
  Appointment,
  Calendar,
  MechanicSummary,
  OpeningHours,
  TimeOff,
} from '../../core/api/models';
import { minutesOf, weekdayOf } from '../../core/i18n/days';

const HOUR = 60;
/** What is shorter still gets as much room as this, or nobody could read or hit it. */
const SHORTEST = 30;

/** Minutes after midnight, on the clock of the shop. */
export interface Span {
  readonly from: number;
  readonly to: number;
}

/** What one mechanic has on a day, or what nobody has taken on yet. */
export interface Share {
  /** Left out for what nobody has taken on. */
  readonly mechanic?: MechanicSummary;
  readonly appointments: readonly Appointment[];
  readonly timeOff?: TimeOff;
}

/** An appointment in the column of its mechanic, beside those at the same time. */
export interface Block {
  readonly appointment: Appointment;
  readonly span: Span;
  readonly lane: number;
  readonly lanes: number;
}

/** Nobody comes, so the time is free again. */
export function hasFallenAway({ status }: Appointment): boolean {
  return status === 'CANCELLED' || status === 'NO_SHOW';
}

export function spanOf({ startTime, endTime }: Appointment): Span {
  return { from: minutesOf(startTime), to: minutesOf(endTime) };
}

export function covers({ fromDay, toDay }: TimeOff, day: string): boolean {
  return fromDay <= day && day <= toDay;
}

/** The shop itself is closed for some days, whatever its hours say. */
export function closureOn(day: string, { timeOff }: Calendar): TimeOff | undefined {
  return timeOff.find((off) => off.mechanic === undefined && covers(off, day));
}

export function openingOn(
  day: string,
  hours: readonly OpeningHours[] = [],
): OpeningHours | undefined {
  const weekday = weekdayOf(day);
  return hours.find((entry) => entry.weekday === weekday);
}

/**
 * What is on a day, for each mechanic. First what nobody has taken on, if there is anything, and last whoever has left the
 * team since. What has fallen away is not in it.
 */
export function sharesOf(day: string, { appointments, mechanics, timeOff }: Calendar): Share[] {
  const present = appointments.filter((entry) => entry.day === day && !hasFallenAway(entry));
  const nobodys = present.filter(({ mechanic }) => mechanic === undefined);
  const people = new Map(
    [...mechanics, ...present.flatMap(({ mechanic }) => mechanic ?? [])].map((person) => [
      person.id,
      person,
    ]),
  );
  return [
    ...(nobodys.length === 0 ? [] : [{ appointments: nobodys }]),
    ...[...people.values()].map((mechanic) => ({
      mechanic,
      appointments: present.filter((entry) => entry.mechanic?.id === mechanic.id),
      timeOff: timeOff.find((off) => off.mechanic?.id === mechanic.id && covers(off, day)),
    })),
  ];
}

/** Whole hours from opening to closing, and further if something lies outside. Nothing if there is neither. */
export function hoursOf(
  opening: OpeningHours | undefined,
  appointments: readonly Appointment[],
): Span | undefined {
  const spans = [
    ...(opening === undefined
      ? []
      : [{ from: minutesOf(opening.opens), to: minutesOf(opening.closes) }]),
    ...appointments.map(spanOf),
  ];
  if (spans.length === 0) {
    return undefined;
  }
  return {
    from: Math.floor(Math.min(...spans.map(({ from }) => from)) / HOUR) * HOUR,
    to: Math.ceil(Math.max(...spans.map(({ to }) => to)) / HOUR) * HOUR,
  };
}

/** Puts appointments that overlap beside each other. They may, as long as only one of them is promised. */
export function blocksOf(appointments: readonly Appointment[]): Block[] {
  const blocks: Block[] = [];
  let group: Omit<Block, 'lanes'>[] = [];
  let ends: number[] = [];
  const finish = () => {
    blocks.push(...group.map((block) => ({ ...block, lanes: ends.length })));
    group = [];
    ends = [];
  };
  for (const appointment of appointments) {
    const { from, to } = spanOf(appointment);
    const span = { from, to: Math.max(to, from + SHORTEST) };
    if (ends.every((end) => end <= from)) {
      finish();
    }
    const free = ends.findIndex((end) => end <= from);
    const lane = free === -1 ? ends.length : free;
    ends[lane] = span.to;
    group.push({ appointment, span, lane });
  }
  finish();
  return blocks;
}

/** Where a mechanic has nothing yet. A few minutes between two appointments are no room for another. */
export function gapsOf({ from, to }: Span, appointments: readonly Appointment[]): Span[] {
  const gaps: Span[] = [];
  let end = from;
  for (const span of appointments.map(spanOf)) {
    gaps.push({ from: end, to: Math.min(span.from, to) });
    end = Math.max(end, span.to);
  }
  gaps.push({ from: end, to });
  return gaps.filter((gap) => gap.to - gap.from >= SHORTEST);
}
