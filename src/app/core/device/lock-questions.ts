import { inject, Injectable } from '@angular/core';
import { Texts } from '../i18n/texts';
import { Overlays } from '../overlays/overlays';

/** What the app asks about its lock. Browsers never load it. */
@Injectable({ providedIn: 'root' })
export class LockQuestions {
  private readonly t = inject(Texts).t;
  private readonly overlays = inject(Overlays);

  /** What the system shows next to its own question for a finger or a face. */
  reason(): string {
    return this.t('lock.reason');
  }

  /** Whether to switch the lock on. Once, after the first sign-in on this phone. */
  offer(): Promise<boolean> {
    return this.overlays.confirm({
      title: this.t('lock.offerTitle'),
      text: this.t('lock.offerText'),
      confirm: this.t('lock.offerYes'),
      cancel: this.t('lock.offerNo'),
    });
  }
}
