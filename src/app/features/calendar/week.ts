import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Calendar, OpeningHours } from '../../core/api/models';
import { weekOf } from '../../core/i18n/days';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { hasFallenAway } from '../../shared/appointments/appointment';
import { AppointmentState } from '../../shared/appointments/appointment-state';
import { AppointmentSubject } from '../../shared/appointments/appointment-subject';
import { closureOn, covers, openingOn } from '../../shared/appointments/open-days';

/** Seven days with everyone together, one line for each appointment. Side by side on a desktop, below each other on a phone. */
@Component({
  selector: 'app-week',
  imports: [AppointmentState, AppointmentSubject, RouterLink],
  template: `
    <ol class="days numeric">
      @for (entry of days(); track entry.day) {
        <li [class.closed]="entry.isClosed" [class.today]="entry.day === today()">
          <h3>
            <a
              routerLink="."
              [queryParams]="{ view: null, day: entry.day }"
              queryParamsHandling="merge"
              [attr.aria-current]="entry.day === today() ? 'date' : null"
            >
              {{ formats.dayOfWeek(entry.day) }}
            </a>
          </h3>
          @if (entry.isClosed) {
            <p>{{ t('calendar.closed') }}</p>
          }
          @for (person of entry.away; track $index) {
            <p>{{ t('calendar.named', { name: person, text: t('calendar.off') }) }}</p>
          }
          @if (entry.appointments.length > 0) {
            <ol>
              @for (appointment of entry.appointments; track appointment.id) {
                <li>
                  <a [routerLink]="['/appointments', appointment.id]">
                    <span class="when">{{ appointment.startTime }}</span>
                    &ngsp;<app-appointment-subject [appointment]="appointment" [small]="true" />
                    &ngsp;
                    <app-appointment-state
                      [class.visually-hidden]="appointment.status === 'CONFIRMED'"
                      [status]="appointment.status"
                    />
                  </a>
                </li>
              }
            </ol>
          } @else if (!entry.isClosed) {
            <p>{{ t('calendar.nothing') }}</p>
          }
        </li>
      }
    </ol>
  `,
  styleUrl: './week.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Week {
  /** Any day of the week. */
  readonly day = input.required<string>();
  readonly calendar = input.required<Calendar>();
  /** Left out as long as nobody knows them. */
  readonly openingHours = input<readonly OpeningHours[]>();
  readonly today = input.required<string>();

  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;

  protected readonly days = computed(() => {
    const calendar = this.calendar();
    const hours = this.openingHours();
    const present = calendar.appointments.filter((entry) => !hasFallenAway(entry));
    return weekOf(this.day()).map((day) => ({
      day,
      isClosed:
        closureOn(day, calendar) !== undefined ||
        (hours !== undefined && openingOn(day, hours) === undefined),
      away: calendar.timeOff.flatMap((off) =>
        off.mechanic !== undefined && covers(off, day) ? off.mechanic.fullName : [],
      ),
      appointments: present.filter((entry) => entry.day === day),
    }));
  });
}
