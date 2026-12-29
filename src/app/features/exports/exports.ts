import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DocumentsApi } from '../../core/api/documents-api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Texts } from '../../core/i18n/texts';
import { Download } from '../../shared/download/download';
import { Period } from '../../shared/filters/period';
import { PeriodFields } from '../../shared/filters/period-fields';
import { Page } from '../../shared/page/page';

/** Everything that the shop has written down, as tables. In the language of whoever is going to read them. */
@Component({
  selector: 'app-exports',
  imports: [Download, Page, PeriodFields],
  template: `
    <app-page [heading]="t('exports.title')" [back]="{ address: '/shop', name: t('shop.title') }">
      <p class="about">{{ t('exports.about') }}</p>
      <section>
        <div>
          <h2>{{ t('customers.title') }}</h2>
          <p>{{ t('exports.customersAbout') }}</p>
        </div>
        <app-download
          [label]="t('exports.customers')"
          [fileName]="fileOf('exports.customersFile')"
          [file]="customers"
        />
      </section>
      <section>
        <div>
          <h2>{{ t('vehicles.title') }}</h2>
          <p>{{ t('exports.vehiclesAbout') }}</p>
        </div>
        <app-download
          [label]="t('exports.vehicles')"
          [fileName]="fileOf('exports.vehiclesFile')"
          [file]="vehicles"
        />
      </section>
      <section>
        <div>
          <h2>{{ t('work.title') }}</h2>
          <p>{{ t('exports.workAbout') }}</p>
          <div class="filters">
            <app-period-fields [period]="period()" (chosen)="period.set($event)" />
          </div>
        </div>
        <app-download [label]="t('exports.work')" [fileName]="workFile()" [file]="serviceRecords" />
      </section>
    </app-page>
  `,
  styleUrl: './exports.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Exports {
  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly language = inject(Language);
  private readonly documentsApi = inject(DocumentsApi);

  protected readonly period = signal<Period>({});
  protected readonly customers = () => this.documentsApi.customers(this.language.forApi());
  protected readonly vehicles = () => this.documentsApi.vehicles(this.language.forApi());
  protected readonly serviceRecords = () =>
    this.documentsApi.serviceRecords({ ...this.period(), language: this.language.forApi() });

  protected readonly workFile = computed(() => {
    const { from, to } = this.period();
    return from === undefined && to === undefined
      ? this.fileOf('exports.workFile')
      : this.t('exports.workFile', {
          day: [from, to ?? this.formats.today()].filter(Boolean).join('_'),
        });
  });

  protected fileOf(
    name: 'exports.customersFile' | 'exports.vehiclesFile' | 'exports.workFile',
  ): string {
    return this.t(name, { day: this.formats.today() });
  }
}
