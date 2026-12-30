import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Texts } from '../../core/i18n/texts';
import { CoverHeading } from './cover-heading';

/** The server no longer takes this version of the app (ADR 0020). Browsers load the newest one by themselves. */
@Component({
  selector: 'app-outdated',
  imports: [CoverHeading],
  template: `
    <main>
      <h1 appCoverHeading>{{ t('outdated.title') }}</h1>
      <p>{{ t('outdated.text') }}</p>
      @if (store()) {
        <button class="button button-large" type="button" (click)="openStore.emit()">
          {{ t('outdated.store') }}
        </button>
      }
    </main>
  `,
  styleUrl: './cover.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Outdated {
  /** Whether it is known where the store has this app. */
  readonly store = input.required<boolean>();
  readonly openStore = output();

  protected readonly t = inject(Texts).t;
}
