import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthApi } from '../../core/api/auth-api';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { Field } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { NEW_PASSWORD_MESSAGES } from '../../shared/forms/new-password-messages';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { newPassword, required } from '../../shared/forms/validators';
import { PublicPage } from '../../shared/public-page/public-page';
import { LinkOutcome } from './link-outcome';

/** The page behind the link for a forgotten password. */
@Component({
  selector: 'app-reset-password',
  imports: [
    Field,
    FieldControl,
    FormActions,
    LinkOutcome,
    PageHeading,
    PublicPage,
    ReactiveFormsModule,
    Revealable,
    SaveForm,
  ],
  template: `
    <app-public-page [hasForm]="true">
      @if (link.state() === 'ready') {
        <form [formGroup]="form" [appSaveForm]="save">
          <h1 appPageHeading>{{ t('reset.title') }}</h1>
          <p class="about">{{ t('reset.text') }}</p>
          <fieldset>
            <legend class="visually-hidden">{{ t('reset.title') }}</legend>
            <app-field
              [label]="t('password.next')"
              [hint]="t('field.newPasswordHint')"
              [messages]="passwordMessages"
            >
              <app-revealable>
                <input
                  class="control"
                  type="password"
                  formControlName="newPassword"
                  appControl
                  autocomplete="new-password"
                />
              </app-revealable>
            </app-field>
          </fieldset>
          <app-form-actions
            [docked]="false"
            [label]="t('password.save')"
            [answerLost]="t('link.maybeDone')"
          />
        </form>
      } @else {
        <app-link-outcome kind="reset" />
      }
    </app-public-page>
  `,
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResetPassword {
  protected readonly t = inject(Texts).t;
  protected readonly link = inject(EmailLink);
  private readonly authApi = inject(AuthApi);

  protected readonly passwordMessages = NEW_PASSWORD_MESSAGES;
  protected readonly form = inject(NonNullableFormBuilder).group({
    newPassword: ['', [required, newPassword]],
  });

  constructor() {
    this.link.open();
  }

  protected readonly save = async (): Promise<void> => {
    const { newPassword } = this.form.getRawValue();
    await this.link.send((token) => this.authApi.resetPassword({ token, newPassword }));
    await this.link.finish('password');
  };
}
