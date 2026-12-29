import { inject, Injectable } from '@angular/core';
import { DocumentsApi } from '../../core/api/documents-api';
import { Formats } from '../../core/i18n/formats';
import { Language } from '../../core/i18n/language';
import { Texts } from '../../core/i18n/texts';
import { Period } from '../filters/period';

/** The tables that a shop can take with it, in the language of whoever is going to read them. */
@Injectable({ providedIn: 'root' })
export class ShopFiles {
  private readonly t = inject(Texts).t;
  private readonly formats = inject(Formats);
  private readonly language = inject(Language);
  private readonly documentsApi = inject(DocumentsApi);

  readonly customers = () => this.documentsApi.customers(this.language.forApi());
  readonly vehicles = () => this.documentsApi.vehicles(this.language.forApi());

  work(period: Period = {}) {
    return this.documentsApi.serviceRecords({ ...period, language: this.language.forApi() });
  }

  nameOf(
    file: 'exports.customersFile' | 'exports.vehiclesFile' | 'exports.workFile',
    day = this.formats.today(),
  ): string {
    return this.t(file, { day });
  }
}
