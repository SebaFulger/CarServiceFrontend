import { computed, Injectable, signal } from '@angular/core';
import { Currency } from '../../core/api/models';
import { ShopSettings } from '../../core/i18n/shop-settings';

/** The settings of the shop that has sent the link, and not of the one that someone may work for. */
@Injectable()
export class ReportSettings implements Pick<ShopSettings, 'currency' | 'timeZone'> {
  readonly currency = signal<Currency>('RON');
  /** The report does not name one. It only matters for the day on which the link ends. */
  readonly timeZone = computed(() => 'Europe/Bucharest');
}
