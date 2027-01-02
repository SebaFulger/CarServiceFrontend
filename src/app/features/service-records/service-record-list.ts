import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';
import { listLoader, loader } from '../../core/api/loader';
import { ServiceRecordQuery, ServiceRecordSort, ServiceRecordStatus } from '../../core/api/models';
import { ServiceRecordsApi } from '../../core/api/service-records-api';
import { UsersApi } from '../../core/api/users-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { STATUS_TEXTS } from '../../core/i18n/work-texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { ListSearches } from '../../core/layout/list-searches';
import { Viewport } from '../../core/layout/viewport';
import { Session } from '../../core/session/session';
import { colleagueOptions } from '../../shared/filters/colleague-options';
import { Filters } from '../../shared/filters/filters';
import { readPeriod } from '../../shared/filters/period';
import { SelectFilter } from '../../shared/filters/select-filter';
import { toOptionalLine } from '../../shared/forms/validators';
import { HistoryEntry } from '../../shared/history-entry/history-entry';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { ShortCopyNote } from '../../shared/signal-line/short-copy-note';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { Plate } from '../../shared/plate/plate';
import { SearchField } from '../../shared/search-field/search-field';
import { RowLink } from '../../shared/table/row-link';
import { SortHeader } from '../../shared/table/sort-header';
import { SortSelect } from '../../shared/table/sort-select';
import { nextSorting, readSorting, SortOptions } from '../../shared/table/sorting';
import { WaitingTag } from '../../shared/waiting/waiting-tag';
import { WaitingWork } from '../../shared/waiting/waiting-work';
import { WorkStatus } from '../../shared/work-status/work-status';

const SORTS: SortOptions<ServiceRecordSort> = {
  SERVICE_DATE: { text: 'work.date', direction: 'DESC' },
  MILEAGE_KM: { text: 'work.mileage', direction: 'DESC' },
  TOTAL: { text: 'work.total', direction: 'DESC' },
};

const STATUSES = Object.keys(STATUS_TEXTS) as ServiceRecordStatus[];

/** All the work of the shop, whatever the car. */
@Component({
  selector: 'app-service-record-list',
  imports: [
    Filters,
    HistoryEntry,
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
    SelectFilter,
    ShortCopyNote,
    SortHeader,
    SortSelect,
    WaitingTag,
    WorkStatus,
  ],
  templateUrl: './service-record-list.html',
  styleUrl: './service-record-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceRecordList {
  /** These are bound to the address. What was searched for is not, see `ListSearches`. */
  readonly from = input<string>();
  readonly to = input<string>();
  readonly mechanicId = input<string>();
  readonly status = input<string>();
  readonly sort = input<string>();
  readonly direction = input<string>();
  readonly page = input<string>();

  protected readonly session = inject(Session);
  protected readonly waitingWork = inject(WaitingWork);
  protected readonly wide = inject(Viewport).wide;
  protected readonly formats = inject(Formats);
  protected readonly t = inject(Texts).t;
  protected readonly listAddress = inject(ListAddress);
  private readonly recordsApi = inject(ServiceRecordsApi);
  private readonly usersApi = inject(UsersApi);

  protected readonly sorts = SORTS;
  protected readonly q = inject(ListSearches).work;
  protected readonly skeletonRows = Array.from({ length: 8 }, (_row, index) => index);

  protected readonly sorting = computed(() =>
    readSorting(SORTS, 'SERVICE_DATE', this.sort(), this.direction()),
  );
  protected readonly days = computed(() => readPeriod(this.from(), this.to()));
  protected readonly statuses = computed(() =>
    STATUSES.map((id) => ({ id, name: this.t(STATUS_TEXTS[id]) })),
  );
  /** Anyone may have edited the address, and the API refuses a status that it does not know. */
  protected readonly chosenStatus = computed(() =>
    STATUSES.find((status) => status === this.status()),
  );

  protected readonly records = listLoader(
    (): ServiceRecordQuery => ({
      ...this.sorting(),
      ...this.days(),
      q: toOptionalLine(this.q()),
      mechanicId: toOptionalLine(this.mechanicId() ?? ''),
      status: this.chosenStatus(),
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.recordsApi.list(query),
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
    return [from ?? to, this.mechanicId(), this.chosenStatus()].filter(Boolean).length;
  });
  protected readonly narrowed = computed(() => this.filterCount() > 0 || this.q().trim() !== '');

  constructor() {
    addIcons({ addOutline });
  }

  protected search(text: string): void {
    this.q.set(text);
    this.listAddress.startOver();
  }

  protected sortBy(sort: ServiceRecordSort): void {
    this.listAddress.show(nextSorting(SORTS, this.sorting(), sort));
  }

  protected showAll(): void {
    this.q.set('');
    this.listAddress.show({
      from: undefined,
      to: undefined,
      mechanicId: undefined,
      status: undefined,
    });
  }
}
