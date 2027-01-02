import { Weekday } from '../api/models';

/**
 * Calendar days such as `2027-03-28` and times such as `10:00`, as they stand on the clock of the shop. Nothing here turns
 * them into moments, because that would take the time zone of the shop, and the browser may be in another one (ADR 0026).
 */

const DAY_MS = 24 * 60 * 60_000;
const WEEK = 7;

/** From Monday, as weeks are printed here in both languages. */
export const WEEKDAYS: readonly Weekday[] = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

/** The last minute that an appointment can end at. */
export const LAST_MINUTE = 24 * 60 - 1;

/** Reads a day from the address, which anyone may have edited. */
export function readDay(text = ''): string | undefined {
  const moment = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(text) ? text : '');
  // The 31st of February is read as the 3rd of March.
  return !Number.isNaN(moment) && dayAt(moment) === text ? text : undefined;
}

/** Reads a time from the address. */
export function readTime(text = ''): string | undefined {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(text) ? text : undefined;
}

export function addDays(day: string, count: number): string {
  // A day without a time is midnight UTC, where every day has 24 hours.
  return dayAt(Date.parse(day) + count * DAY_MS);
}

/** The same day of another month, or the last one of a month that is shorter. */
export function addMonths(day: string, count: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + count, 0));
  return dayAt(last.setUTCDate(Math.min(date, last.getUTCDate())));
}

/** How many days later the other day is. */
export function daysBetween(day: string, other: string): number {
  return (Date.parse(other) - Date.parse(day)) / DAY_MS;
}

export function weekdayOf(day: string): Weekday {
  return WEEKDAYS[weekdayIndex(day)];
}

/** The seven days of the week that a day is in. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -weekdayIndex(day));
  return Array.from({ length: WEEK }, (_, index) => addDays(monday, index));
}

/** The weeks of the month that a day is in, with the days of other months that share them. */
export function weeksOfMonth(day: string): string[][] {
  const month = day.slice(0, 7);
  const weeks: string[][] = [];
  let week = weekOf(`${month}-01`);
  while (week.some((other) => other.startsWith(month))) {
    weeks.push(week);
    week = weekOf(addDays(week[0], WEEK));
  }
  return weeks;
}

/** How many minutes after midnight the clock shows this time. */
export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function timeAt(minutes: number): string {
  const two = (value: number) => value.toString().padStart(2, '0');
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

function weekdayIndex(day: string): number {
  // The browser counts from Sunday.
  return (new Date(day).getUTCDay() + WEEK - 1) % WEEK;
}

function dayAt(moment: number): string {
  return new Date(moment).toISOString().slice(0, 10);
}
