import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Appointment } from '../../core/api/models';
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
        <app-appointment-subject [appointment]="appointment()" />
        &ngsp;
        @if (appointment().vehicle; as vehicle) {
          <span>{{ vehicle.brand }} {{ vehicle.model }}</span>
          &ngsp;
        }
        @if (withMechanic() && appointment().mechanic; as mechanic) {
          <span class="meta">{{ mechanic.fullName }}</span>
          &ngsp;
        }
        @if (appointment().notes; as notes) {
          <span class="notes">{{ notes }}</span>
          &ngsp;
        }
        <!-- Nearly all of them are confirmed, so only the rest says where it stands. Screen readers hear it always. -->
        <app-appointment-state
          [class.visually-hidden]="appointment().status === 'CONFIRMED'"
          [status]="appointment().status"
        />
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
}
