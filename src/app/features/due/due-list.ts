import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { listLoader } from '../../core/api/loader';
import { DueItem } from '../../core/api/models';
import { RemindersApi } from '../../core/api/reminders-api';
import { Texts } from '../../core/i18n/texts';
import { ListAddress, PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { onNewDay } from '../../core/layout/on-new-day';
import { onReturn } from '../../core/layout/on-return';
import { Viewport } from '../../core/layout/viewport';
import { WaysBack } from '../../core/layout/ways-back';
import { Session } from '../../core/session/session';
import { CallNote } from '../../shared/due/call-note';
import { DueItems } from '../../shared/due/due-items';
import { DueRow } from '../../shared/due/due-row';
import { onCallNoted } from '../../shared/due/noted-calls';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { PhoneLink } from '../../shared/phone-link/phone-link';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { Segmented } from '../../shared/segmented/segmented';
import { RowLink } from '../../shared/table/row-link';

type Shown = 'to-call' | 'all';

/** Whom to call: the cars that need something soon and whose customers do not know yet, the most urgent first. */
@Component({
  selector: 'app-due-list',
  imports: [
    CallNote,
    DueItems,
    DueRow,
    Message,
    Page,
    Pager,
    PhoneLink,
    Plate,
    ProblemMessage,
    ResultCount,
    RouterLink,
    RowLink,
    Segmented,
  ],
  templateUrl: './due-list.html',
  styleUrl: './due-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DueList {
  // Bound to the address.
  readonly page = input<string>();
  readonly show = input<string>();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly back = inject(WaysBack).fromMenu;
  protected readonly t = inject(Texts).t;
  protected readonly formatPlate = formatPlate;
  private readonly remindersApi = inject(RemindersApi);

  protected readonly skeletonRows = [1, 2, 3, 4, 5, 6];

  private readonly listAddress = inject(ListAddress);

  protected readonly shown = computed((): Shown => (this.show() === 'all' ? 'all' : 'to-call'));
  protected readonly choices = computed(() => [
    { value: 'to-call' as const, text: this.t('due.toCall') },
    { value: 'all' as const, text: this.t('due.all') },
  ]);

  protected readonly vehicles = listLoader(
    () => ({
      told: this.shown() === 'all' ? undefined : false,
      page: pageIndex(this.page()),
      size: PAGE_SIZE,
    }),
    (query) => this.remindersApi.due(query),
  );

  constructor() {
    // On a phone every call leaves the app for a while.
    onReturn(() => {
      this.vehicles.reload();
    });
    onNewDay(() => {
      this.vehicles.reload();
    });
    onCallNoted(() => {
      this.vehicles.reload();
    });
  }

  protected choose(shown: Shown): void {
    this.listAddress.show({ show: shown === 'all' ? shown : undefined });
  }

  /** Of a message without an answer nobody knows whether it has arrived. */
  protected needsCall(items: readonly DueItem[]): boolean {
    return items.some(({ told }) => told === undefined || told.status === 'UNKNOWN');
  }
}
