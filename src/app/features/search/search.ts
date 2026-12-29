import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Texts } from '../../core/i18n/texts';
import { Page } from '../../shared/page/page';
import { SearchEverything } from '../../shared/search-everything/search-everything';

/** The search on a phone, where the keyboard leaves no room for anything else. */
@Component({
  selector: 'app-search',
  imports: [Page, SearchEverything],
  template: `
    <app-page [heading]="t('search.title')" [searchable]="false">
      <app-search-everything />
    </app-page>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Search {
  protected readonly t = inject(Texts).t;
}
