import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthApi } from '../../core/api/auth-api';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { FormActions } from '../../shared/forms/form-actions';
import { SaveForm } from '../../shared/forms/save-form';
import { PublicPage } from '../../shared/public-page/public-page';
import { LinkOutcome } from './link-outcome';

/** The page behind the link that confirms another email. */
@Component({
  selector: 'app-confirm-email',
  imports: [FormActions, LinkOutcome, PageHeading, PublicPage, ReactiveFormsModule, SaveForm],
  template: `
    <app-public-page>
      @if (link.state() === 'ready') {
        <form [formGroup]="form" [appSaveForm]="confirm">
          <h1 appPageHeading>{{ t('link.confirmEmail') }}</h1>
          <p class="about">{{ t('link.confirmEmailText') }}</p>
          <app-form-actions
            [docked]="false"
            [label]="t('link.confirmEmailButton')"
            [busyLabel]="t('link.confirming')"
            [answerLost]="t('link.maybeDone')"
          />
        </form>
      } @else {
        <app-link-outcome kind="email" />
      }
    </app-public-page>
  `,
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmEmail {
  protected readonly t = inject(Texts).t;
  protected readonly link = inject(EmailLink);
  private readonly authApi = inject(AuthApi);

  /** Has no fields. It gives the button the same behaviour as every other one that sends something. */
  protected readonly form = inject(NonNullableFormBuilder).group({});

  constructor() {
    this.link.open();
  }

  protected readonly confirm = async (): Promise<void> => {
    await this.link.send((token) => this.authApi.confirmEmailChange({ token }));
    await this.link.finish('email');
  };
}
