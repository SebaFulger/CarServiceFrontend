import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Download } from '../../shared/download/download';
import { ShopFiles } from '../../shared/download/shop-files';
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
          [fileName]="files.nameOf('exports.customersFile')"
          [file]="files.customers"
        />
      </section>
      <section>
        <div>
          <h2>{{ t('vehicles.title') }}</h2>
          <p>{{ t('exports.vehiclesAbout') }}</p>
        </div>
        <app-download
          [label]="t('exports.vehicles')"
          [fileName]="files.nameOf('exports.vehiclesFile')"
          [file]="files.vehicles"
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
        <app-download [label]="t('exports.work')" [fileName]="workFile()" [file]="work" />
      </section>
    </app-page>
  `,
  styleUrl: './exports.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Exports {
  protected readonly t = inject(Texts).t;
  protected readonly files = inject(ShopFiles);
  private readonly formats = inject(Formats);

  protected readonly period = signal<Period>({});
  protected readonly work = () => this.files.work(this.period());

  protected readonly workFile = computed(() => {
    const { from, to } = this.period();
    return from === undefined && to === undefined
      ? this.files.nameOf('exports.workFile')
      : this.files.nameOf(
          'exports.workFile',
          [from, to ?? this.formats.today()].filter(Boolean).join('_'),
        );
  });
}
