import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthApi } from '../../core/api/auth-api';
import { EmailChangePreview } from '../../core/api/models';
import { Texts } from '../../core/i18n/texts';
import { PageHeading } from '../../core/layout/page-heading';
import { EmailLink } from '../../core/session/email-link';
import { Field, FieldMessages } from '../../shared/forms/field';
import { FieldControl } from '../../shared/forms/field-control';
import { FormActions } from '../../shared/forms/form-actions';
import { Revealable } from '../../shared/forms/revealable';
import { SaveForm } from '../../shared/forms/save-form';
import { required } from '../../shared/forms/validators';
import { PublicPage } from '../../shared/public-page/public-page';
import { LinkOutcome } from './link-outcome';

/**
 * The page behind the link that confirms another email. Anyone can have such a link sent to a stranger, who
 * might take it for an invitation. So it says whose account this is, and only the password of that account
 * can confirm it (ADR 0012).
 */
@Component({
  selector: 'app-confirm-email',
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
  templateUrl: './confirm-email.html',
  styleUrl: './auth.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmEmail {
  protected readonly t = inject(Texts).t;
  protected readonly link = inject(EmailLink);
  private readonly authApi = inject(AuthApi);

  protected readonly messages: FieldMessages = { INCORRECT_PASSWORD: 'emailChange.incorrect' };
  protected readonly account = linkedSignal<number, EmailChangePreview | undefined>({
    source: this.link.count,
    computation: () => undefined,
  });

  private readonly builder = inject(NonNullableFormBuilder);
  /** Has no fields. It gives the button the same behaviour as every other one that sends something. */
  protected readonly opening = this.builder.group({});
  protected readonly form = this.builder.group({ password: ['', required] });

  constructor() {
    this.link.open();
  }

  protected readonly open = async (): Promise<void> => {
    this.account.set(await this.link.send((token) => this.authApi.lookUpEmailChange({ token })));
  };

  protected readonly confirm = async (): Promise<void> => {
    const { password } = this.form.getRawValue();
    await this.link.send((token) => this.authApi.confirmEmailChange({ token, password }));
    await this.link.finish('email');
  };
}
