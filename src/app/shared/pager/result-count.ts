import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Loader } from '../../core/api/loader';
import { CountKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { PageInfo } from './page-info';

/** Says how much there is. A screen reader reads it out after every search. */
@Component({
  selector: 'app-result-count',
  template: '{{ text() }}',
  host: { role: 'status', class: 'numeric' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResultCount {
  readonly results = input.required<Loader<PageInfo>>();
  /** What is being counted. */
  readonly noun = input.required<CountKey>();

  private readonly texts = inject(Texts);

  protected readonly text = computed(() => {
    const { data, loading } = this.results();
    const total = data()?.totalItems;
    if (loading()) {
      return this.texts.t('action.loading');
    }
    return total === undefined ? '' : this.texts.count(this.noun(), total);
  });
}
