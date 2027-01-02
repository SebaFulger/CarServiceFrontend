import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { loader } from '../../core/api/loader';
import { JobsAndTotal } from '../../core/api/models';
import { ReportsApi } from '../../core/api/reports-api';
import { Formats } from '../../core/i18n/formats';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { ListAddress } from '../../core/layout/list-address';
import { WaysBack } from '../../core/layout/ways-back';
import { PeriodFields } from '../../shared/filters/period-fields';
import { readPeriod } from '../../shared/filters/period';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { Page } from '../../shared/page/page';
import { Segmented } from '../../shared/segmented/segmented';
import { chosenDays, daysOf, isSame, PeriodName, PERIODS, readPeriodName } from './report-period';

const PERIOD_TEXTS: Record<PeriodName, TextKey> = {
  month: 'reports.month',
  'last-month': 'reports.lastMonth',
  year: 'reports.year',
  days: 'reports.days',
};

/** What was finished in a period. Every number comes from the server, and nothing is added up here. */
@Component({
  selector: 'app-reports',
  imports: [Message, Page, PeriodFields, ProblemMessage, RouterLink, Segmented],
  templateUrl: './reports.html',
  styleUrl: './reports.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Reports {
  // Bound to the address, which anyone may have edited.
  readonly period = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();

  protected readonly formats = inject(Formats);
  protected readonly back = inject(WaysBack).fromMenu;
  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
  private readonly address = inject(ListAddress);
  private readonly reportsApi = inject(ReportsApi);

  protected readonly shownPeriod = computed(() => readPeriodName(this.period()));
  protected readonly periods = computed(() =>
    PERIODS.map((value) => ({ value, text: this.t(PERIOD_TEXTS[value]) })),
  );
  protected readonly typedDays = computed(() => readPeriod(this.from(), this.to()));
  private readonly days = computed(
    () => {
      const period = this.shownPeriod();
      return period === 'days'
        ? chosenDays(this.from(), this.to())
        : daysOf(period, this.formats.today());
    },
    // The same days are not asked for again under another name.
    { equal: isSame },
  );
  /** Why these days have no report. */
  protected readonly refusal = computed((): TextKey | undefined => {
    switch (this.days()) {
      case 'incomplete':
        return 'reports.incomplete';
      case 'too-long':
        return 'reports.tooLong';
      default:
        return undefined;
    }
  });

  /** The last report stays while the next one is on its way. It says itself which days it is about. */
  protected readonly report = loader(
    () => {
      const days = this.days();
      return typeof days === 'string' ? undefined : days;
    },
    (days) => this.reportsApi.work(days),
    () => true,
  );
  protected readonly sentence = computed(() => {
    const report = this.report.data();
    return report && this.inWords(report);
  });

  protected choose(period: PeriodName): void {
    const days = this.days();
    // Whoever wants other days begins with those on the page.
    const chosen = period === 'days' && typeof days !== 'string' ? days : {};
    this.address.show({
      from: undefined,
      to: undefined,
      ...chosen,
      period: period === 'month' ? undefined : period,
    });
  }

  protected chooseDays({ from, to }: { readonly from?: string; readonly to?: string }): void {
    this.address.show({ from, to });
  }

  private inWords({ jobs, total }: JobsAndTotal): string {
    return this.t('reports.sum', {
      jobs: this.count('count.finishedJobs', jobs),
      total: this.formats.money(total),
    });
  }
}
