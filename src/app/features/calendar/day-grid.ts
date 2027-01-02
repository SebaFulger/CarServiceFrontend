import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OpeningHours, TimeOff } from '../../core/api/models';
import { APPOINTMENT_TEXTS } from '../../core/i18n/appointment-texts';
import { minutesOf, timeAt } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Session } from '../../core/session/session';
import { AppointmentSubject } from '../../shared/appointments/appointment-subject';
import { blocksOf, Share, Span } from './day-plan';

const HOUR = 60;
const HALF_HOUR = 30;

/**
 * A day on a desktop: a column for each mechanic, and down it the hours. In the source it is one list by time, and that is
 * how it is read out. The columns and the empty hours are only for the eye and the mouse: the button of the page does the
 * same.
 */
@Component({
  selector: 'app-day-grid',
  imports: [AppointmentSubject, RouterLink],
  templateUrl: './day-grid.html',
  // Whoever scrolls the hours with the keyboard needs somewhere to stand.
  host: { role: 'region', tabindex: '0', '[attr.aria-label]': 'formats.longDay(day())' },
  styleUrl: './day-grid.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayGrid {
  readonly day = input.required<string>();
  readonly shares = input.required<readonly Share[]>();
  readonly hours = input.required<Span>();
  /** Left out if the shop is closed. */
  readonly opening = input<OpeningHours>();
  /** Whether a click on an empty time may book it. */
  readonly bookable = input.required<boolean>();
  readonly removed = output<TimeOff>();

  protected readonly session = inject(Session);
  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  protected readonly statusTexts = APPOINTMENT_TEXTS;

  protected readonly length = computed(() => this.hours().to - this.hours().from);
  protected readonly columns = computed(() =>
    this.shares().map((share) => {
      const blocks = blocksOf(share.appointments);
      return { share, blocks, lanes: Math.max(1, ...blocks.map(({ lanes }) => lanes)) };
    }),
  );
  /** A column in which some stand beside each other gets room for all of them. */
  protected readonly template = computed(() =>
    this.columns()
      .map(({ lanes }) => `minmax(calc(${lanes} * var(--size-lane)), ${lanes}fr)`)
      .join(' '),
  );
  protected readonly lanes = computed(() =>
    this.columns().reduce((sum, { lanes }) => sum + lanes, 0),
  );
  protected readonly blocks = computed(() => {
    const { from } = this.hours();
    return this.columns()
      .flatMap(({ share, blocks }, index) =>
        blocks.map(({ appointment, span, lane, lanes }) => ({
          appointment,
          mechanic: share.mechanic?.fullName ?? this.t('calendar.nobody'),
          column: index + 1,
          from: span.from - from,
          length: span.to - span.from,
          lane,
          lanes,
        })),
      )
      .sort((one, other) => one.from - other.from);
  });
  protected readonly daysOff = computed(() =>
    this.columns().flatMap(({ share: { mechanic, timeOff } }, index) =>
      mechanic === undefined || timeOff === undefined
        ? []
        : { mechanic: mechanic.fullName, timeOff, column: index + 1 },
    ),
  );
  protected readonly rows = computed(() => {
    const { from, to } = this.hours();
    const opening = this.opening();
    const isOpen = (minutes: number) =>
      opening !== undefined &&
      minutes + HOUR > minutesOf(opening.opens) &&
      minutes < minutesOf(opening.closes);
    return steps(from, to, HOUR).map((minutes) => ({
      time: timeAt(minutes),
      isOpen: isOpen(minutes),
    }));
  });
  protected readonly slots = computed(() => {
    const { from, to } = this.hours();
    return steps(from, to, HALF_HOUR).map(timeAt);
  });
}

function steps(from: number, to: number, step: number): number[] {
  return Array.from({ length: (to - from) / step }, (_, index) => from + index * step);
}
