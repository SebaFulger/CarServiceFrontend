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
      @if (waiting() > 0) {
        <p>{{ t('outdated.waiting', { count: count('count.unsent', waiting()) }) }}</p>
      }
      @if (store()) {
        <button class="button button-large" type="button" (click)="openStore.emit()">
          {{ t('outdated.store') }}
        </button>
      }
      @if (readable()) {
        <button class="button button-large button-quiet" type="button" (click)="read.emit()">
          {{ t('outdated.read') }}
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
  /** How much has yet to be sent. */
  readonly waiting = input(0);
  /** Whether the phone still has a copy to look things up in. */
  readonly readable = input(false);
  readonly openStore = output();
  readonly read = output();

  private readonly texts = inject(Texts);
  protected readonly t = this.texts.t;
  protected readonly count = this.texts.count;
}
