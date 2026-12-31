import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { AppointmentStatus } from '../../core/api/models';
import { APPOINTMENT_TEXTS } from '../../core/i18n/appointment-texts';
import { Texts } from '../../core/i18n/texts';

/** Where an appointment stands, as a word. What is not promised yet stands out. */
@Component({
  selector: 'app-appointment-state',
  template: '{{ t(texts[status()]) }}',
  styleUrl: '../../shared/work-status/work-status.css',
  host: { '[class.open]': "status() === 'REQUESTED'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentState {
  readonly status = input.required<AppointmentStatus>();

  protected readonly t = inject(Texts).t;
  protected readonly texts = APPOINTMENT_TEXTS;
}
