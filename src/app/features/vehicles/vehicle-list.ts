import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { loader } from '../../core/api/loader';
import { VehicleQuery, VehicleSort } from '../../core/api/models';
import { VehiclesApi } from '../../core/api/vehicles-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, pageIndex } from '../../core/layout/list-address';
import { Viewport } from '../../core/layout/viewport';
import { Session } from '../../core/session/session';
import { toOptionalLine } from '../../shared/forms/validators';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { readPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { SearchField } from '../../shared/search-field/search-field';
import { RowLink } from '../../shared/table/row-link';
import { SortHeader } from '../../shared/table/sort-header';
import { nextSorting, readSorting, SortOptions } from '../../shared/table/sorting';

const PAGE_SIZE = 20;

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
    SortHeader,
  ],
  templateUrl: './vehicle-list.html',
  styleUrl: './vehicle-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VehicleList {
  /** All four are bound to the address, so a search can be bookmarked, sent and returned to. */
  readonly q = input<string>();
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
  protected readonly sortOptions = Object.entries(SORTS).map(([value, { text }]) => ({
    value: value as VehicleSort,
    text,
  }));

  protected readonly sorting = computed(() =>
    readSorting(SORTS, 'CREATED_AT', this.sort(), this.direction()),
  );

  protected readonly vehicles = loader(
    (): VehicleQuery => ({
      ...this.sorting(),
      q: toOptionalLine(this.q() ?? ''),
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.vehiclesApi.list(query),
    { keepPrevious: true },
  );

  /** A plate that is not here yet most likely belongs to a car that has just come in. */
  protected readonly newPlate = computed(() =>
    this.session.canEdit() ? readPlate(this.q() ?? '') : undefined,
  );

  constructor() {
    addIcons({ addOutline });
  }

  protected search(text: string): void {
    this.listAddress.show({ q: text || undefined });
  }

  protected sortBy(sort: VehicleSort): void {
    this.listAddress.show(nextSorting(SORTS, this.sorting(), sort));
  }
}
