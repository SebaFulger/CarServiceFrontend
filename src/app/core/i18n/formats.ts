import { computed, inject, Injectable } from '@angular/core';
import { ServerClock } from '../device/server-clock';
import { Language } from './language';
import { ShopSettings } from './shop-settings';

/** Dates, numbers and money in the active language. Like `Texts`, safe to call from a template. */
@Injectable({ providedIn: 'root' })
export class Formats {
  private readonly language = inject(Language);
  private readonly settings = inject(ShopSettings);
  private readonly clock = inject(ServerClock);

  private readonly currency = this.settings.currency;
  private readonly timeZone = this.settings.timeZone;

  // A calendar day has no time zone. It is parsed as midnight UTC, so it has to be shown in UTC.
  private readonly dayFormat = computed(
    () => new Intl.DateTimeFormat(this.language.locale(), { ...SHORT_DAY, timeZone: 'UTC' }),
  );
  private readonly longDayFormat = computed(
    () => new Intl.DateTimeFormat(this.language.locale(), { ...LONG_DAY, timeZone: 'UTC' }),
  );
  private readonly headingDayFormat = computed(
    () => new Intl.DateTimeFormat(this.language.locale(), { ...HEADING_DAY, timeZone: 'UTC' }),
  );
  private readonly weekDayFormat = computed(
    () => new Intl.DateTimeFormat(this.language.locale(), { ...DAY_OF_WEEK, timeZone: 'UTC' }),
  );
  private readonly monthFormat = computed(
    () => new Intl.DateTimeFormat(this.language.locale(), { ...MONTH, timeZone: 'UTC' }),
  );
  private readonly periodFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.language.locale(), {
        ...MONTH,
        day: 'numeric',
        timeZone: 'UTC',
      }),
  );
  private readonly momentFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.language.locale(), { ...SHORT_DAY, timeZone: this.timeZone() }),
  );
  private readonly momentWithTimeFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.language.locale(), {
        ...SHORT_DAY,
        hour: '2-digit',
        minute: '2-digit',
        timeZone: this.timeZone(),
      }),
  );
  private readonly timeFormat = computed(
    () =>
      new Intl.DateTimeFormat(this.language.locale(), {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: this.timeZone(),
      }),
  );
  private readonly listFormat = computed(() => new Intl.ListFormat(this.language.locale()));
  private readonly wholeFormat = computed(() => new Intl.NumberFormat(this.language.locale()));
  private readonly amountFormat = computed(
    () =>
      new Intl.NumberFormat(this.language.locale(), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
  );
  // Without groups: "1.500" could be a thousand and a half, or one and a half.
  private readonly quantityFormat = computed(
    () =>
      new Intl.NumberFormat(this.language.locale(), {
        maximumFractionDigits: 3,
        useGrouping: false,
      }),
  );
  private readonly kilometreFormat = computed(
    () => new Intl.NumberFormat(this.language.locale(), { style: 'unit', unit: 'kilometer' }),
  );
  private readonly moneyFormat = computed(
    () =>
      new Intl.NumberFormat(this.language.locale(), {
        style: 'currency',
        currency: this.currency(),
        // "640,00 lei" is how Romanians write it, but "lei 640.00" is not English.
        currencyDisplay: this.language.current() === 'ro' ? 'narrowSymbol' : 'symbol',
      }),
  );

  /** A calendar day such as `2026-12-18`. */
  day(day: string): string {
    return this.dayFormat().format(new Date(day));
  }

  /** The same day with its weekday, to check a date at a glance. */
  longDay(day: string): string {
    return this.longDayFormat().format(new Date(day));
  }

  /** A day of this year as a heading: Marți, 12 ianuarie. */
  dayAsHeading(day: string): string {
    const text = this.headingDayFormat().format(new Date(day));
    return text.charAt(0).toLocaleUpperCase(this.language.locale()) + text.slice(1);
  }

  /** A day among those of its week. */
  dayOfWeek(day: string): string {
    return this.weekDayFormat().format(new Date(day));
  }

  /** Only its weekday: marți, or mar. where it is short. */
  weekday(day: string, length: 'long' | 'short'): string {
    return new Intl.DateTimeFormat(this.language.locale(), {
      weekday: length,
      timeZone: 'UTC',
    }).format(new Date(day));
  }

  /** The month that a day is in, with its year. */
  month(day: string): string {
    return this.monthFormat().format(new Date(day));
  }

  /** Several days in a row, without saying twice what both ends have in common. */
  period(from: string, to: string): string {
    return this.periodFormat().formatRange(new Date(from), new Date(to));
  }

  /** The day of a moment such as `createdAt`, in the time zone of the shop. */
  dayOf(moment: string): string {
    return this.momentFormat().format(new Date(moment));
  }

  /** A moment to the minute, in the time zone of the shop. */
  moment(moment: string): string {
    return this.momentWithTimeFormat().format(new Date(moment));
  }

  /** The time of day of a moment, in the time zone of the shop. */
  time(moment: string): string {
    return this.timeFormat().format(new Date(moment));
  }

  /** Several things in one sentence: a, b și c. */
  list(items: readonly string[]): string {
    return this.listFormat().format(items);
  }

  /** Today in the shop. After midnight in Romania it is still yesterday in UTC. */
  today(): string {
    return dayIn(this.timeZone(), this.clock.now());
  }

  /** What the clock on the wall of the shop shows, as the API writes it: 09:05. */
  timeNow(): string {
    const time = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
    const part = clockIn(this.timeZone(), this.clock.now(), time);
    return `${part('hour')}:${part('minute')}`;
  }

  whole(value: number): string {
    return this.wholeFormat().format(value);
  }

  /** How many hours or pieces: 1,5. */
  quantity(value: number): string {
    return this.quantityFormat().format(value);
  }

  /** What groups thousands: a dot in Romanian, a comma in English. */
  groupMark(): string {
    const parts = this.wholeFormat().formatToParts(1_000_000);
    return parts.find((part) => part.type === 'group')?.value ?? '';
  }

  kilometres(value: number): string {
    return this.kilometreFormat().format(value);
  }

  /** The size of a file: 640 kB, 1,4 MB. */
  fileSize(bytes: number): string {
    const large = bytes >= 1_000_000;
    return new Intl.NumberFormat(this.language.locale(), {
      style: 'unit',
      unit: large ? 'megabyte' : 'kilobyte',
      maximumFractionDigits: large ? 1 : 0,
    }).format(large ? bytes / 1_000_000 : bytes && Math.max(1, bytes / 1000));
  }

  money(value: number): string {
    return this.moneyFormat().format(value);
  }

  /** Money without its currency, for a field that names the currency in its label. */
  amount(value: number): string {
    return this.amountFormat().format(value);
  }

  /** The currency as it appears next to an amount: lei, RON, €. */
  currencyName(): string {
    const parts = this.moneyFormat().formatToParts(0);
    return parts.find((part) => part.type === 'currency')?.value ?? this.currency();
  }
}

/** Which day it is in a time zone at a moment, in milliseconds. */
export function dayIn(timeZone: string, moment: number): string {
  const day = { year: 'numeric', month: '2-digit', day: '2-digit' } as const;
  const part = clockIn(timeZone, moment, day);
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function clockIn(
  timeZone: string,
  moment: number,
  options: Intl.DateTimeFormatOptions,
): (type: string) => string {
  const parts = new Intl.DateTimeFormat('en-US', { ...options, timeZone }).formatToParts(
    new Date(moment),
  );
  return (type) => parts.find((part) => part.type === type)?.value ?? '';
}

const SHORT_DAY = { day: 'numeric', month: 'short', year: 'numeric' } as const;
const DAY_OF_WEEK = { weekday: 'short', day: 'numeric', month: 'short' } as const;
const MONTH = { month: 'long', year: 'numeric' } as const;
const LONG_DAY = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } as const;
const HEADING_DAY = { weekday: 'long', day: 'numeric', month: 'long' } as const;
