import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Appointment } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { Plate } from '../../shared/plate/plate';

/** Who comes: the plate, or the name of someone whose car is not known yet. That name goes 30 days later. */
@Component({
  selector: 'app-appointment-subject',
  imports: [Plate],
  template: `
    @if (appointment().vehicle; as vehicle) {
      <app-plate [number]="vehicle.licensePlate" [small]="small()" />
    } @else {
      <strong>{{ appointment().contactName ?? t('calendar.unknownVehicle') }}</strong>
    }
  `,
  styleUrl: './appointment-subject.css',
  host: { '[class.small]': 'small()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentSubject {
  readonly appointment = input.required<Appointment>();
  readonly small = input(false);

  protected readonly t = inject(Texts).t;
}
