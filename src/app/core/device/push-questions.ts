import { inject, Injectable } from '@angular/core';
import { Texts } from '../i18n/texts';
import { Overlays } from '../overlays/overlays';

/** The words around notifications. Browsers never load it. */
@Injectable({ providedIn: 'root' })
export class PushQuestions {
  private readonly t = inject(Texts).t;
  private readonly overlays = inject(Overlays);

  /** Before the question of the system, which can be asked only once and gives no reason. */
  offer(): Promise<boolean> {
    return this.overlays.confirm({
      title: this.t('push.offerTitle'),
      text: this.t('push.offerText'),
      confirm: this.t('push.offerYes'),
      cancel: this.t('push.offerNo'),
    });
  }

  /** What Android calls these notifications in its settings. */
  channel(): string {
    return this.t('push.channel');
  }
}
