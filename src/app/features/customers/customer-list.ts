import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { CustomersApi } from '../../core/api/customers-api';
import { listLoader } from '../../core/api/loader';
import { CustomerQuery, CustomerSort } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { ListSearches } from '../../core/layout/list-searches';
import { Viewport } from '../../core/layout/viewport';
import { WaysBack } from '../../core/layout/ways-back';
import { Session } from '../../core/session/session';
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

const SORTS: SortOptions<CustomerSort> = {
  NAME: { text: 'customers.sortName', direction: 'ASC' },
  CREATED_AT: { text: 'customers.sortAdded', direction: 'DESC' },
};

@Component({
  selector: 'app-customer-list',
  imports: [
    IonIcon,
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
  templateUrl: './customer-list.html',
  styleUrl: './customer-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerList {
  /** These are bound to the address. What was searched for is not, see `ListSearches`. */
  readonly archived = input<string>();
  readonly sort = input<string>();
  readonly direction = input<string>();
  readonly page = input<string>();

  protected readonly session = inject(Session);
  protected readonly back = inject(WaysBack).fromMenu;
  protected readonly wide = inject(Viewport).wide;
  protected readonly formats = inject(Formats);
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
  private readonly customersApi = inject(CustomersApi);
  private readonly listAddress = inject(ListAddress);

  protected readonly skeletonRows = Array.from({ length: 8 }, (_row, index) => index);
  protected readonly sorts = SORTS;
  protected readonly q = inject(ListSearches).customers;

  protected readonly sorting = computed(() =>
    readSorting(SORTS, 'NAME', this.sort(), this.direction()),
  );
  protected readonly inArchive = computed(() => this.archived() === 'true');
  protected readonly parts = computed(() => [
    { value: 'false', text: this.t('customers.active') },
    { value: 'true', text: this.t('customers.archived') },
  ]);

  protected readonly customers = listLoader(
    (): CustomerQuery => ({
      ...this.sorting(),
      q: toOptionalLine(this.q()),
      archived: this.inArchive(),
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.customersApi.list(query),
  );

  constructor() {
    addIcons({ addOutline });
  }

  protected search(text: string): void {
    this.q.set(text);
    this.listAddress.startOver();
  }

  protected show(archived: string): void {
    this.listAddress.show({ archived: archived === 'true' ? archived : undefined });
  }

  protected sortBy(sort: CustomerSort): void {
    this.listAddress.show(nextSorting(SORTS, this.sorting(), sort));
  }
}
