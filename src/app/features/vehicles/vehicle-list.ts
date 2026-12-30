import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { listLoader } from '../../core/api/loader';
import { VehicleQuery, VehicleSort } from '../../core/api/models';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { ListSearches } from '../../core/layout/list-searches';
import { Viewport } from '../../core/layout/viewport';
import { Session } from '../../core/session/session';
import { toOptionalLine } from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { ShortCopyNote } from '../../shared/signal-line/short-copy-note';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { readPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { SearchField } from '../../shared/search-field/search-field';
import { RowLink } from '../../shared/table/row-link';
import { SortHeader } from '../../shared/table/sort-header';
import { SortSelect } from '../../shared/table/sort-select';
import { nextSorting, readSorting, SortOptions } from '../../shared/table/sorting';
import { VehicleRows } from '../../shared/vehicle-rows/vehicle-rows';

const SORTS: SortOptions<VehicleSort> = {
  CREATED_AT: { text: 'vehicles.sortAdded', direction: 'DESC' },
  LICENSE_PLATE: { text: 'vehicles.sortPlate', direction: 'ASC' },
  BRAND: { text: 'vehicles.sortBrand', direction: 'ASC' },
  YEAR: { text: 'vehicles.sortYear', direction: 'DESC' },
  CUSTOMER_NAME: { text: 'vehicles.sortCustomer', direction: 'ASC' },
};

@Component({
  selector: 'app-vehicle-list',
  imports: [
    IonIcon,
    Message,
    Page,
    Pager,
    Plate,
    ProblemMessage,
    ResultCount,
    RouterLink,
    RowLink,
    SearchField,
    ShortCopyNote,
    SortHeader,
    SortSelect,
    VehicleRows,
  ],
  templateUrl: './vehicle-list.html',
  styleUrl: './vehicle-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehicleList {
  /** These are bound to the address. What was searched for is not, see `ListSearches`. */
  readonly sort = input<string>();
  readonly direction = input<string>();
  readonly page = input<string>();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  private readonly vehiclesApi = inject(VehiclesApi);
  private readonly listAddress = inject(ListAddress);

  protected readonly skeletonRows = Array.from({ length: 8 }, (_row, index) => index);
  protected readonly sorts = SORTS;
  protected readonly q = inject(ListSearches).vehicles;

  protected readonly sorting = computed(() =>
    readSorting(SORTS, 'CREATED_AT', this.sort(), this.direction()),
  );

  protected readonly vehicles = listLoader(
    (): VehicleQuery => ({
      ...this.sorting(),
      q: toOptionalLine(this.q()),
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.vehiclesApi.list(query),
  );

  /** A plate that is not here yet most likely belongs to a car that has just come in. */
  protected readonly newPlate = computed(() =>
    this.session.canEdit() ? readPlate(this.q()) : undefined,
  );

  constructor() {
    addIcons({ addOutline });
  }

  protected search(text: string): void {
    this.q.set(text);
    this.listAddress.startOver();
  }

  protected sortBy(sort: VehicleSort): void {
    this.listAddress.show(nextSorting(SORTS, this.sorting(), sort));
  }
}
