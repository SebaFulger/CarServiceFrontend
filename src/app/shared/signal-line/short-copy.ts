import { computed, inject, Injectable } from '@angular/core';
import { OFFLINE_COPY } from '../../core/device/offline-copy';
import { Texts } from '../../core/i18n/texts';

/** A large shop does not fit on a phone. Without a signal, what is not found may only be missing here. */
@Injectable({ providedIn: 'root' })
export class ShortCopy {
  private readonly t = inject(Texts).t;
  private readonly copy = inject(OFFLINE_COPY);

  /** Empty with a signal, or if everything is on the phone. */
  readonly note = computed(() =>
    this.copy?.asOf() !== undefined && !this.copy.complete() ? this.t('offline.incomplete') : '',
  );
}
