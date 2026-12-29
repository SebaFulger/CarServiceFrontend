import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { ServiceRecordStatus } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { STATUS_TEXTS } from '../../core/i18n/work-texts';

/** How far a piece of work has come, like a stamp on a job sheet. What still has to be done stands out. */
@Component({
  selector: 'app-work-status',
  template: '{{ t(texts[status()]) }}',
  styleUrl: './work-status.css',
  host: { '[class.open]': "status() === 'DRAFT' || status() === 'IN_PROGRESS'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkStatus {
  readonly status = input.required<ServiceRecordStatus>();

  protected readonly t = inject(Texts).t;
  protected readonly texts = STATUS_TEXTS;
}
