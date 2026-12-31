import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TimeOff } from '../../core/api/models';
import { minutesOf, timeAt } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Session } from '../../core/session/session';
import { AppointmentRow } from '../../shared/appointments/appointment-row';
import { gapsOf, Share, Span, spanOf } from './day-plan';

/** Nobody books a minute that is almost over. */
const QUARTER = 15;

/** The day of one mechanic on a phone: what they have and where there is room, one below the other. */
@Component({
  selector: 'app-day-rows',
  imports: [AppointmentRow, RouterLink],
  template: `
    @if (share().timeOff; as timeOff) {
      <div class="off">
        <p>
          <strong>{{ t('calendar.off') }}</strong>
          {{ timeOff.notes }}
        </p>
        @if (session.isOwner()) {
          <button class="link" type="button" (click)="removed.emit(timeOff)">
            {{ t('timeOff.delete') }}
          </button>
        }
      </div>
    }
    @if (rows().length > 0) {
      <ol class="numeric">
        @for (row of rows(); track row.span.from + (row.appointment?.id ?? '')) {
          <li>
            @if (row.appointment; as appointment) {
              <app-appointment-row [appointment]="appointment" />
            } @else if (bookable()) {
              <a
                class="free"
                routerLink="/appointments/new"
                [queryParams]="{
                  day: day(),
                  startTime: time(row.span.from),
                  mechanicId: share().mechanic?.id,
                }"
              >
                {{ time(row.span.from) }}–{{ time(row.span.to) }}
                <span>{{ t('calendar.free') }}</span>
              </a>
            } @else {
              <p class="free">
                {{ time(row.span.from) }}–{{ time(row.span.to) }}
                <span>{{ t('calendar.free') }}</span>
              </p>
            }
          </li>
        }
      </ol>
    }
  `,
  styleUrl: './day-rows.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DayRows {
  readonly day = input.required<string>();
  readonly share = input.required<Share>();
  /** From opening to closing. Left out if the shop is closed. */
  readonly hours = input<Span>();
  readonly bookable = input.required<boolean>();
  readonly removed = output<TimeOff>();

  protected readonly session = inject(Session);
  protected readonly t = inject(Texts).t;
  protected readonly time = timeAt;
  private readonly formats = inject(Formats);

  protected readonly rows = computed(() => {
    const { appointments } = this.share();
    return [
      ...appointments.map((appointment) => ({ span: spanOf(appointment), appointment })),
      ...this.gaps().map((span) => ({ span, appointment: undefined })),
    ].sort((one, other) => one.span.from - other.span.from);
  });

  /** Room for somebody, from now on. What nobody has taken on is not a person who could have any. */
  private gaps(): Span[] {
    const { mechanic, timeOff, appointments } = this.share();
    const hours = this.hours();
    const today = this.formats.today();
    if (
      mechanic === undefined ||
      timeOff !== undefined ||
      hours === undefined ||
      this.day() < today
    ) {
      return [];
    }
    const now = this.day() === today ? minutesOf(this.formats.timeNow()) : 0;
    const from = Math.max(hours.from, Math.ceil(now / QUARTER) * QUARTER);
    return gapsOf(
      { from, to: hours.to },
      appointments.filter((appointment) => spanOf(appointment).to > from),
    );
  }
}
