import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { listLoader } from '../../core/api/loader';
import { AdminShopQuery, AdminShopSort, ShopState } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { Viewport } from '../../core/layout/viewport';
import { toOptionalLine } from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { SearchField } from '../../shared/search-field/search-field';
import { Segmented } from '../../shared/segmented/segmented';
import { RowLink } from '../../shared/table/row-link';
import { SortHeader } from '../../shared/table/sort-header';
import { SortSelect } from '../../shared/table/sort-select';
import { nextSorting, readSorting, SortOptions } from '../../shared/table/sorting';
import { AdminClient } from './admin-client';
import { FeatureList } from './feature-list';
import { STATE_FILTERS, STATE_TEXTS } from './state-texts';

const SORTS: SortOptions<AdminShopSort> = {
  NAME: { text: 'admin.sortName', direction: 'ASC' },
  CREATED_AT: { text: 'admin.sortCreated', direction: 'DESC' },
};
const EVERY_STATE = 'ALL';
const STATES = Object.keys(STATE_TEXTS) as ShopState[];

/**
 * What is switched off for everybody, and which shops exist and how much they use. Nothing about their customers, vehicles,
 * work or people.
 */
@Component({
  selector: 'app-shop-list',
  imports: [
    FeatureList,
    Message,
    Page,
    Pager,
    ProblemMessage,
    ResultCount,
    RouterLink,
    RowLink,
    SearchField,
    Segmented,
    SortHeader,
    SortSelect,
  ],
  templateUrl: './shop-list.html',
  styleUrl: './shop-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShopList {
  /** These are bound to the address. */
  readonly state = input<string>();
  readonly sort = input<string>();
  readonly direction = input<string>();
  readonly page = input<string>();

  protected readonly wide = inject(Viewport).wide;
  protected readonly formats = inject(Formats);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
  private readonly client = inject(AdminClient);
  private readonly listAddress = inject(ListAddress);

  protected readonly skeletonRows = Array.from({ length: 8 }, (_row, index) => index);
  protected readonly sorts = SORTS;
  protected readonly stateTexts = STATE_TEXTS;
  protected readonly q = this.client.search;

  protected readonly sorting = computed(() =>
    readSorting(SORTS, 'CREATED_AT', this.sort(), this.direction()),
  );
  /** Anyone may have edited the address, and the API refuses a state that it does not know. */
  protected readonly chosenState = computed(() => STATES.find((state) => state === this.state()));
  protected readonly choice = computed(() => this.chosenState() ?? EVERY_STATE);
  protected readonly choices = computed(() => [
    { value: EVERY_STATE, text: this.t('admin.all') },
    ...STATES.map((value) => ({ value, text: this.t(STATE_FILTERS[value]) })),
  ]);

  protected readonly shops = listLoader(
    (): AdminShopQuery => ({
      ...this.sorting(),
      q: toOptionalLine(this.q()),
      state: this.chosenState(),
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.client.shops(query),
  );

  protected searchFor(text: string): void {
    this.q.set(text);
    this.listAddress.startOver();
  }

  protected show(state: string): void {
    this.listAddress.show({ state: state === EVERY_STATE ? undefined : state });
  }

  protected showAll(): void {
    this.q.set('');
    this.listAddress.show({ state: undefined });
  }

  protected sortBy(sort: AdminShopSort): void {
    this.listAddress.show(nextSorting(SORTS, this.sorting(), sort));
  }
}
