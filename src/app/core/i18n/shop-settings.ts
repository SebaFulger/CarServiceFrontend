import { computed, inject, Injectable, Signal } from '@angular/core';
import { Currency } from '../api/models';
import { Session } from '../session/session';

/** What the shop decides about how money and moments are written. */
@Injectable({ providedIn: 'root' })
export class ShopSettings {
  private readonly session = inject(Session);

  /** Only the example on the landing page is shown without a shop. */
  readonly currency: Signal<Currency> = computed(() => this.session.shop()?.currency ?? 'RON');
  readonly timeZone: Signal<string> = computed(
    () => this.session.shop()?.timeZone ?? 'Europe/Bucharest',
  );
}
