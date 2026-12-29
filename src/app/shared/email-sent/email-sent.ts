import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Attempt, Work } from '../../core/api/attempt';
import { ProblemTexts } from '../../core/i18n/problem-texts';
import { Texts } from '../../core/i18n/texts';
import { Notice } from '../notice/notice';

/**
 * What to do while an email is on its way. The server never says whether an address has an account, so
 * neither does this: the texts are true in both cases. The content is a hint for the page at hand.
 */
@Component({
  selector: 'app-email-sent',
  imports: [Notice],
  template: `
    <p class="lead">{{ text() }}</p>
    <ng-content />
    <p>{{ t('emailSent.hint') }}</p>
    @if (sending.problem(); as problem) {
      <app-notice>{{ problemTexts.describe(problem) }}</app-notice>
    } @else if (repeated() && !sending.busy()) {
      <app-notice kind="info">{{ again() }}</app-notice>
    }
    <div class="ways">
      <button
        class="button button-quiet"
        type="button"
        [attr.aria-disabled]="sending.busy() || null"
        (click)="sendAgain()"
      >
        {{ sending.busy() ? t('emailSent.sending') : t('emailSent.sendAgain') }}
      </button>
      <button class="button button-quiet" type="button" (click)="editAddress.emit()">
        {{ t('emailSent.change') }}
      </button>
    </div>
  `,
  styleUrl: './email-sent.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmailSent {
  /** Where the email went, what to do with it and how long its link works. */
  readonly text = input.required<string>();
  readonly resend = input.required<Work>();
  /** Says which of the links works, once another email is on its way. */
  readonly again = input.required<string>();
  /** The address was wrong. What was typed is still in the form. */
  readonly editAddress = output();

  protected readonly t = inject(Texts).t;
  protected readonly problemTexts = inject(ProblemTexts);
  protected readonly sending = new Attempt({ endsWithPage: true });
  protected readonly repeated = signal(false);

  protected async sendAgain(): Promise<void> {
    await this.sending.run(async (stillOpen) => {
      await this.resend()(stillOpen);
      this.repeated.set(true);
    });
  }
}
