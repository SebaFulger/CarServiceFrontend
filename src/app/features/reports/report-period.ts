import { addDays, addMonths, daysBetween, readDay } from '../../core/i18n/days';

/** In the address and in the order of the menu. `days` are any two that someone has chosen. */
export const PERIODS = ['month', 'last-month', 'year', 'days'] as const;
export type PeriodName = (typeof PERIODS)[number];

export interface Days {
  readonly from: string;
  readonly to: string;
}

/** The API refuses a report with more days than this between its ends. */
const MOST_DAYS = 365;

/** Reads a period from the address, which anyone may have edited. */
export function readPeriodName(text: string | undefined): PeriodName {
  return PERIODS.find((name) => name === text) ?? 'month';
}

/** The days of a period that does not have to be chosen by hand. */
export function daysOf(period: Exclude<PeriodName, 'days'>, today: string): Days {
  const first = firstOfMonth(today);
  switch (period) {
    case 'month':
      return { from: first, to: today };
    case 'last-month':
      return { from: addMonths(first, -1), to: addDays(first, -1) };
    case 'year':
      // With this month there are twelve.
      return { from: addMonths(first, -11), to: today };
  }
}

/** The two days that were chosen, or why there is no report for them. */
export function chosenDays(from = '', to = ''): Days | 'incomplete' | 'too-long' {
  const first = readDay(from);
  const last = readDay(to);
  if (first === undefined || last === undefined || first > last) {
    return 'incomplete';
  }
  return daysBetween(first, last) > MOST_DAYS ? 'too-long' : { from: first, to: last };
}

export function isSame(one: Days | string, other: Days | string): boolean {
  return typeof one === 'string' || typeof other === 'string'
    ? one === other
    : one.from === other.from && one.to === other.to;
}

function firstOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}
