import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline, optionsOutline } from 'ionicons/icons';
import { loader } from '../../core/api/loader';
import { ServiceRecordQuery, ServiceRecordSort } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { UsersApi } from '../../core/api/users-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { Viewport } from '../../core/layout/viewport';
import { Session } from '../../core/session/session';
import { toOptionalLine } from '../../shared/forms/validators';
import { HistoryEntry } from '../../shared/history-entry/history-entry';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { Plate } from '../../shared/plate/plate';
import { SearchField } from '../../shared/search-field/search-field';
import { RowLink } from '../../shared/table/row-link';
import { SortHeader } from '../../shared/table/sort-header';
import { SortSelect } from '../../shared/table/sort-select';
import { nextSorting, readSorting, SortOptions } from '../../shared/table/sorting';
import { colleagueOptions } from './colleague-options';

const SORTS: SortOptions<ServiceRecordSort> = {
  SERVICE_DATE: { text: 'work.date', direction: 'DESC' },
  MILEAGE_KM: { text: 'work.mileage', direction: 'DESC' },
  TOTAL: { text: 'work.total', direction: 'DESC' },
};

/** All the work of the shop, whatever the car. */
@Component({
  selector: 'app-service-record-list',
  imports: [
    HistoryEntry,
    IonIcon,
    Message,
    NgTemplateOutlet,
    Page,
    Pager,
    Plate,
    ProblemMessage,
    ResultCount,
    RouterLink,
    RowLink,
    SearchField,
    SortHeader,
    SortSelect,
  ],
  templateUrl: './service-record-list.html',
  styleUrl: './service-record-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceRecordList {
  /** All of these are bound to the address, so a search can be bookmarked, sent and returned to. */
  readonly q = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();
  readonly mechanicId = input<string>();
  readonly sort = input<string>();
  readonly direction = input<string>();
  readonly page = input<string>();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  protected readonly listAddress = inject(ListAddress);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly usersApi = inject(UsersApi);

  protected readonly sorts = SORTS;
  protected readonly skeletonRows = Array.from({ length: 8 }, (_row, index) => index);
  protected readonly filtersOpen = signal(false);

  protected readonly sorting = computed(() =>
    readSorting(SORTS, 'SERVICE_DATE', this.sort(), this.direction()),
  );
  protected readonly days = computed(() => {
    const from = day(this.from());
    const to = day(this.to());
    // The API refuses a period that ends before it starts.
    return from !== undefined && to !== undefined && from > to ? { from } : { from, to };
  });

  protected readonly records = loader(
    (): ServiceRecordQuery => ({
      ...this.sorting(),
      ...this.days(),
      q: toOptionalLine(this.q() ?? ''),
      mechanicId: toOptionalLine(this.mechanicId() ?? ''),
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.recordsApi.list(query),
    { keepPrevious: true },
  );

  /** Only an owner may see the team. */
  protected readonly team = loader(
    () => (this.session.isOwner() ? {} : undefined),
    () => this.usersApi.wholeTeam(),
  );

  /**
   * Whose work can be singled out: anyone's for an owner, their own for a mechanic. Whoever the address
   * names is always there, or a part of the work would look like all of it.
   */
  protected readonly people = computed(() => {
    const user = this.session.user();
    const people =
      user?.role === 'MECHANIC'
        ? [{ id: user.id, name: this.t('work.onlyMe') }]
        : colleagueOptions(this.team.data(), this.t);
    const chosen = this.mechanicId();
    if (chosen && !people.some(({ id }) => id === chosen)) {
      const work = this.records.data()?.items.find(({ mechanic }) => mechanic.id === chosen);
      people.push({ id: chosen, name: work?.mechanic.fullName ?? this.t('work.someone') });
    }
    return people;
  });

  /** The two ends of a period count as one. */
  protected readonly filterCount = computed(() => {
    const { from, to } = this.days();
    return [from ?? to, this.mechanicId()].filter(Boolean).length;
  });
  protected readonly narrowed = computed(
    () => this.filterCount() > 0 || toOptionalLine(this.q() ?? '') !== undefined,
  );

  constructor() {
    addIcons({ addOutline, optionsOutline });
  }

  protected chooseDay(end: 'from' | 'to', box: HTMLInputElement): void {
    // While a year is being typed the date is complete, but in the year 2, 20 or 202.
    if (!box.validity.valid) {
      return;
    }
    const days = { ...this.days(), [end]: box.value || undefined };
    if (days.from !== undefined && days.to !== undefined && days.from > days.to) {
      // The day that was chosen last counts. The API refuses a period that ends before it starts.
      days[end === 'from' ? 'to' : 'from'] = undefined;
    }
    this.listAddress.show(days);
  }

  protected sortBy(sort: ServiceRecordSort): void {
    this.listAddress.show(nextSorting(SORTS, this.sorting(), sort));
  }

  protected showAll(): void {
    this.listAddress.show({
      q: undefined,
      from: undefined,
      to: undefined,
      mechanicId: undefined,
    });
  }
}

/** Reads a day from the address, which anyone may have edited. */
function day(text = ''): string | undefined {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(text) ? text : NaN);
  // The 31st of February is read as the 3rd of March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text) ? text : undefined;
}
