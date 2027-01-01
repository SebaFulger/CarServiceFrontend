import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Texts } from '../../core/i18n/texts';

/** Holds the place of a form until the values to change have arrived. */
@Component({
  selector: 'app-form-skeleton',
  template: `
    <p class="visually-hidden" role="status">{{ t('action.loading') }}</p>
    @for (field of [1, 2, 3, 4]; track field) {
      <span class="skeleton label"></span>
      <span class="skeleton control"></span>
    }
  `,
  styleUrl: './form-skeleton.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormSkeleton {
  protected readonly t = inject(Texts).t;
}
