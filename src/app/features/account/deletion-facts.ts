import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Texts } from '../../core/i18n/texts';

/** What goes with an account and what the shop keeps. The stores ask for a page that says it to everyone. */
@Component({
  selector: 'app-deletion-facts',
  template: `
    <section>
      <h2>{{ t('deletion.now') }}</h2>
      <ul class="points">
        <li>{{ t('deletion.nowData') }}</li>
        <li>{{ t('deletion.nowSessions') }}</li>
        <li>{{ t('deletion.nowBackups') }}</li>
      </ul>
    </section>
    <section>
      <h2>{{ t('deletion.stays') }}</h2>
      <ul class="points">
        <li>{{ t('deletion.staysWork') }}</li>
        <li>{{ t('deletion.staysName') }}</li>
      </ul>
    </section>
  `,
  styleUrl: './deletion-facts.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeletionFacts {
  protected readonly t = inject(Texts).t;
}
