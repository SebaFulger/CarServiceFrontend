import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** A sentence that needs attention, next to what it is about. */
@Component({
  selector: 'app-notice',
  template: '<ng-content />',
  styleUrl: './notice.css',
  host: {
    '[attr.role]': 'kind() === "danger" ? "alert" : "status"',
    '[class]': 'kind()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Notice {
  readonly kind = input<'danger' | 'info'>('danger');
}
