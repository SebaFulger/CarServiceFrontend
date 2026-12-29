import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DocumentsApi } from '../../core/api/documents-api';
import { Formats } from '../../core/i18n/formats';
import { Texts } from '../../core/i18n/texts';
import { Download } from '../../shared/download/download';

/** Everything the shop has about one customer, as a file for them. Its name does not say whose data it is. */
@Component({
  selector: 'app-customer-download',
  imports: [Download],
  template: `
    <app-download [label]="t('customer.export')" [fileName]="fileName()" [file]="file" />
    <p>{{ t('customer.exportAbout') }}</p>
  `,
  styleUrl: './customer-download.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CustomerDownload {
  readonly id = input.required<string>();

  protected readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly documentsApi = inject(DocumentsApi);

  protected readonly fileName = computed(() =>
    this.t('customer.exportFile', { day: this.formats.today() }),
  );
  protected readonly file = () => this.documentsApi.customerData(this.id());
}
