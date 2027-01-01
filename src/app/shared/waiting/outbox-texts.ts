import { inject, Injectable } from '@angular/core';
import { Texts } from '../../core/i18n/texts';

/** What the queue of a phone has to say by itself. Browsers never load it. */
@Injectable({ providedIn: 'root' })
export class OutboxTexts {
  private readonly t = inject(Texts).t;

  /** For a clock that is more than five minutes off. Once is enough. */
  clockWrong(): string {
    return this.t('outbox.clockWrong');
  }
}
