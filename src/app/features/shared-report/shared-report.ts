import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject } from '@angular/core';
import { Meta } from '@angular/platform-browser';
import { from, tap } from 'rxjs';
import { DocumentsApi } from '../../core/api/documents-api';
import { loader } from '../../core/api/loader';
import { SharedReport as Report, SharedJob } from '../../core/api/models';
import { Formats } from '../../core/i18n/formats';
import { FUEL_TEXTS } from '../../core/i18n/fuel-texts';
import { Language } from '../../core/i18n/language';
import { ShopSettings } from '../../core/i18n/shop-settings';
import { TextKey } from '../../core/i18n/text-key';
import { Texts } from '../../core/i18n/texts';
import { KIND_TEXTS } from '../../core/i18n/work-texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { Download } from '../../shared/download/download';
import { LanguageSwitch } from '../../shared/language-switch/language-switch';
import { Message } from '../../shared/message/message';
import { ProblemMessage } from '../../shared/message/problem-message';
import { PhoneLink } from '../../shared/phone-link/phone-link';
import { formatPlate } from '../../shared/plate/format-plate';
import { Plate } from '../../shared/plate/plate';
import { ReportSettings } from './report-settings';

/**
 * What a shop shows a customer, without an account. The token of the link is only in memory, so the page
 * cannot be loaded again without the link. That is also what keeps it out of everyone else's hands.
 */
@Component({
  selector: 'app-shared-report',
  imports: [Download, LanguageSwitch, Message, PageHeading, PhoneLink, Plate, ProblemMessage],
  templateUrl: './shared-report.html',
  styleUrl: './shared-report.css',
  providers: [ReportSettings, { provide: ShopSettings, useExisting: ReportSettings }, Formats],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SharedReport {
  protected readonly t = inject(Texts).t;
  protected readonly formats = inject(Formats);
  protected readonly link = inject(EmailLink);
  protected readonly kindTexts = KIND_TEXTS;
  private readonly language = inject(Language);
  private readonly settings = inject(ReportSettings);
  private readonly documentsApi = inject(DocumentsApi);

  /** Another link may be pasted into the same tab, which does not load the page again. */
  protected readonly report = loader(
    () => (this.link.state() === 'ready' ? this.link.count() : undefined),
    () =>
      from(this.link.send((token) => this.documentsApi.sharedReport(token))).pipe(
        tap(({ currency }) => {
          this.settings.currency.set(currency);
        }),
      ),
  );
  /** Newest first, with a heading for every year. */
  protected readonly years = computed(() => {
    const years = new Map<string, SharedJob[]>();
    for (const job of this.report.data()?.jobs ?? []) {
      const year = job.serviceDate.slice(0, 4);
      years.set(year, [...(years.get(year) ?? []), job]);
    }
    return [...years].map(([year, jobs]) => ({ year, jobs }));
  });
  protected readonly fileName = computed(() => {
    const plate = formatPlate(this.report.data()?.vehicle.licensePlate ?? '').replace(/ /g, '');
    return this.t('share.historyFile', { plate });
  });
  protected readonly file = () =>
    from(
      this.link.send((token) => this.documentsApi.sharedReportFile(token, this.language.forApi())),
    );

  constructor() {
    this.link.open();
    const meta = inject(Meta);
    const tag = meta.addTag({ name: 'robots', content: 'noindex, nofollow' });
    inject(DestroyRef).onDestroy(() => {
      if (tag !== null) {
        meta.removeTagElement(tag);
      }
    });
  }

  protected factsOf({ vehicle }: Report): { text: TextKey; value: string }[] {
    const { year, fuel, engine, vin } = vehicle;
    const facts: [TextKey, string | undefined][] = [
      ['vehicles.year', year?.toString()],
      ['vehicle.fuel', fuel && this.t(FUEL_TEXTS[fuel])],
      ['vehicle.engine', engine],
      ['vehicle.vin', vin],
    ];
    return facts.flatMap(([text, value]) => (value === undefined ? [] : [{ text, value }]));
  }

  protected placeOf({ address, city }: Report['shop']): string {
    return [address, city].filter(Boolean).join(', ');
  }
}
