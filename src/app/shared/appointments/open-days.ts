import { Calendar, OpeningHours, TimeOff } from '../../core/api/models';
import { weekdayOf } from '../../core/i18n/days';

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
