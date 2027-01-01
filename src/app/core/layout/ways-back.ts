import { computed, inject, Injectable, Signal } from '@angular/core';
import { TextKey } from '../i18n/text-key';
import { Texts } from '../i18n/texts';
import { FIRST_PAGE } from './first-page';
import { Viewport } from './viewport';
import { Visits } from './visits';

/** Where a page leads back to, and what a screen reader calls it. */
export interface BackLink {
  readonly address: string;
  readonly name: string;
}

/** They lead to cars, customers, jobs and appointments, and people work through them one by one. */
const OVERVIEWS: readonly (readonly [path: string, name: TextKey])[] = [
  [FIRST_PAGE, 'today.title'],
  ['/due', 'due.title'],
  ['/reports', 'reports.title'],
];

@Injectable({ providedIn: 'root' })
export class WaysBack {
  private readonly visits = inject(Visits);
  private readonly wide = inject(Viewport).wide;
  private readonly t = inject(Texts).t;

  /** For a page that phones have no room for in the menu, so there it opens from the page of the account. */
  readonly fromMenu: Signal<BackLink | undefined> = computed(() =>
    this.wide() ? undefined : { address: '/account', name: this.t('account.title') },
  );

  /** To the day, the calls or the report, for someone who came from there. Call it while the page is open. */
  toOverview(): BackLink | undefined {
    const from = OVERVIEWS.find(([path]) => this.visits.isBehind(path));
    return from && { address: this.visits.lastAddressOf(from[0]), name: this.t(from[1]) };
  }
}
