import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Appointment } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { AppointmentState } from './appointment-state';
import { AppointmentSubject } from './appointment-subject';

/** One appointment in a list. The whole row leads to its page. */
@Component({
  selector: 'app-appointment-row',
  imports: [AppointmentState, AppointmentSubject, RouterLink],
  template: `
    <a [routerLink]="['/appointments', appointment().id]">
      <span class="when">
        <strong>{{ appointment().startTime }}</strong
        ><span>–{{ appointment().endTime }}</span>
      </span>
      &ngsp;<span class="what">
        <span class="line">
          <app-appointment-subject [appointment]="appointment()" />
          @if (appointment().vehicle; as vehicle) {
            &ngsp;<span class="car">{{ vehicle.brand }} {{ vehicle.model }}</span>
          }
        </span>
        &ngsp;<span class="rest">
          <span class="line">
            @if (withMechanic()) {
              <span [class.meta]="appointment().mechanic">
                {{ appointment().mechanic?.fullName ?? t('calendar.nobody') }}
              </span>
            }
            &ngsp;
            <!-- Nearly all of them are confirmed, so only the rest says where it stands. Screen readers hear it always. -->
            <app-appointment-state
              [class.visually-hidden]="appointment().status === 'CONFIRMED'"
              [status]="appointment().status"
            />
          </span>
          @if (appointment().notes; as notes) {
            &ngsp;<span class="notes" [class.brief]="brief()">{{ notes }}</span>
          }
        </span>
      </span>
    </a>
  `,
  styleUrl: './appointment-row.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentRow {
  readonly appointment = input.required<Appointment>();
  /** Named where several people are in one list. */
  readonly withMechanic = input(false);
  /** Where only the beginning of the note is needed. */
  readonly brief = input(false);

  protected readonly t = inject(Texts).t;
}
