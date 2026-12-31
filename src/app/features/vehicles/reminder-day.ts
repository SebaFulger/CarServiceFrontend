import { NoticeKind } from '../../core/api/models';
import { addDays, daysBetween, weekdayOf } from '../../core/i18n/days';

/** Days before the one on which something is due, as the server counts them (ADR 0023). */
const PAPER_FIRST = 30;
const PAPER_FIRST_ENDS = 15;
const PAPER_SECOND = 7;
const WORK = 14;
const WORK_OVERDUE = 30;

/**
 * The day on which the customer is reminded of something that they have not heard of yet, or nothing if it is too late for
 * that. Whoever has typed the day of a paper wrong sees here when that would reach the customer.
 */
export function reminderDay(
  kind: Exclude<NoticeKind, 'APPOINTMENT'>,
  dueOn: string,
  today: string,
): string | undefined {
  const daysLeft = daysBetween(today, dueOn);
  if (daysLeft < (kind === 'MAINTENANCE' ? -WORK_OVERDUE : 0)) {
    return undefined;
  }
  const first = kind === 'MAINTENANCE' ? WORK : PAPER_FIRST;
  const isBetween =
    kind !== 'MAINTENANCE' && daysLeft < PAPER_FIRST_ENDS && daysLeft > PAPER_SECOND;
  const planned = addDays(dueOn, isBetween ? -PAPER_SECOND : -first);
  const day = planned > today ? planned : today;
  // Nobody is reminded on a Sunday.
  return weekdayOf(day) === 'SUNDAY' ? addDays(day, 1) : day;
}
