import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { listLoader } from '../../core/api/loader';
import { RemindersApi } from '../../core/api/reminders-api';
import { Texts } from '../../core/i18n/texts';
import { PAGE_SIZE, pageIndex } from '../../core/layout/list-address';
import { onReturn } from '../../core/layout/on-return';
import { Viewport } from '../../core/layout/viewport';
import { WaysBack } from '../../core/layout/ways-back';
import { Session } from '../../core/session/session';
import { DueItems } from '../../shared/due/due-items';
import { DueRow } from '../../shared/due/due-row';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Pager } from '../../shared/pager/pager';
import { ResultCount } from '../../shared/pager/result-count';
import { PhoneLink } from '../../shared/phone-link/phone-link';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { RowLink } from '../../shared/table/row-link';

/** Whom to call: every car that needs something soon, the most urgent first. */
@Component({
  selector: 'app-due-list',
  imports: [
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
  ],
  templateUrl: './due-list.html',
  styleUrl: './due-list.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DueList {
  /** Bound to the address. */
  readonly page = input<string>();

  protected readonly session = inject(Session);
  protected readonly wide = inject(Viewport).wide;
  protected readonly back = inject(WaysBack).fromMenu;
  protected readonly t = inject(Texts).t;
  protected readonly formatPlate = formatPlate;
  private readonly remindersApi = inject(RemindersApi);

  protected readonly skeletonRows = [1, 2, 3, 4, 5, 6];

  protected readonly vehicles = listLoader(
    () => ({ page: pageIndex(this.page()), size: PAGE_SIZE }),
    (query) => this.remindersApi.due(query),
  );

  constructor() {
    // On a phone every call leaves the app for a while.
    onReturn(() => {
      this.vehicles.reload();
    });
  }
}
