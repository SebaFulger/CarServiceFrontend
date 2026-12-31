import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Appointment, Calendar, MechanicSummary } from '../../core/api/models';
import { APPOINTMENT_TEXTS } from '../../core/i18n/appointment-texts';
import { Texts } from '../../core/i18n/texts';
import { AppointmentSubject } from '../../shared/appointments/appointment-subject';
import { sharesOf } from './day-plan';

/** What a mechanic has on a day already, below the time that someone is choosing. */
@Component({
  selector: 'app-mechanic-day',
  imports: [AppointmentSubject],
  template: `
    @if (share().timeOff) {
      <p>{{ t('appointmentForm.isOff', { name: mechanic().fullName }) }}</p>
    } @else if (others().length === 0) {
      <p>{{ t('appointmentForm.hasNothing', { name: mechanic().fullName }) }}</p>
    } @else {
      <p>{{ t('appointmentForm.has', { name: mechanic().fullName }) }}</p>
      <ul class="numeric">
        @for (entry of others(); track entry.id) {
          <li>
            <span>{{ entry.startTime }}–{{ entry.endTime }}</span>
            <app-appointment-subject [appointment]="entry" [small]="true" />
            @if (entry.status !== 'CONFIRMED') {
              <span>{{ t(statusTexts[entry.status]) }}</span>
            }
          </li>
        }
      </ul>
    }
  `,
  styleUrl: './mechanic-day.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MechanicDay {
  readonly mechanic = input.required<MechanicSummary>();
  readonly day = input.required<string>();
  readonly calendar = input.required<Calendar>();
  /** The appointment that is being moved is not in its own way. */
  readonly except = input<Appointment>();

  protected readonly t = inject(Texts).t;
  protected readonly statusTexts = APPOINTMENT_TEXTS;

  protected readonly share = computed(
    () =>
      sharesOf(this.day(), this.calendar()).find(
        ({ mechanic }) => mechanic?.id === this.mechanic().id,
      ) ?? { appointments: [], timeOff: undefined },
  );
  protected readonly others = computed(() =>
    this.share().appointments.filter(({ id }) => id !== this.except()?.id),
  );
}
