import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { Texts } from '../../core/i18n/texts';
import { Notice } from '../notice/notice';
import { CoverHeading } from './cover-heading';

/** What whoever picks up the phone sees until it has recognised its owner. Only the app shows it. */
@Component({
  selector: 'app-locked',
  imports: [CoverHeading, Notice],
  template: `
    <main>
      <h1 appCoverHeading>{{ t('lock.locked') }}</h1>
      @if (failed()) {
        <app-notice>{{ t('lock.notRecognised') }}</app-notice>
      }
      <button
        class="button button-large"
        type="button"
        [attr.aria-disabled]="busy() || null"
        (click)="press()"
      >
        {{ t('lock.open') }}
      </button>
      <button class="button button-large button-quiet" type="button" (click)="usePassword.emit()">
        {{ t('lock.usePassword') }}
      </button>
    </main>
  `,
  styleUrl: './cover.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Locked {
  /** The last attempt was not recognised. */
  readonly failed = input(false);
  /** The system is asking at the moment. */
  readonly busy = input(false);
  readonly unlock = output();
  /** Signs out, so it is the way for someone else as well. */
  readonly usePassword = output();

  protected readonly t = inject(Texts).t;

  protected press(): void {
    if (!this.busy()) {
      this.unlock.emit();
    }
  }
}
